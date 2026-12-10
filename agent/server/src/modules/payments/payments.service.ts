import { getAddress } from "viem";
import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { isPrismaUniqueViolation } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { purgeExpiredWalletChallenges } from "../wallets/wallets.service.js";
import type { PaymentChain, TransferLog } from "./payments.types.js";
import { WatcherConfigurationError } from "./payments.types.js";

const CONFIRMATIONS_REQUIRED = env.QDAY_CONFIRMATIONS_REQUIRED;

/**
 * QDay RPC rejects `eth_getLogs` requests larger than 1000 blocks. We scan
 * sequentially in inclusive chunks so a 5000-block lookback works and a failed
 * mid-scan leaves the cursor unchanged for a safe retry.
 */
export const MAX_LOG_BLOCK_RANGE = 1000n;

export interface WatcherRunResult {
  latestBlock: string;
  observed: number;
  confirmed: number;
  reorged: number;
  expired: number;
}

export interface WatcherOptions {
  now?: () => Date;
}

/** Successful network/token verification is cached per client instance. */
const verifiedChains = new WeakSet<PaymentChain>();

function tokenAddress(): string {
  return getAddress(env.QDAY_TOKEN_ADDRESS);
}

/**
 * Rule 5 from the build brief: verify the chain ID and the token contract
 * before any event is processed. A mismatch disables the watcher rather than
 * recording evidence against the wrong network.
 */
export async function verifyChainConfig(chain: PaymentChain): Promise<void> {
  if (verifiedChains.has(chain)) return;

  const chainId = await chain.getChainId();
  if (chainId !== env.QDAY_CHAIN_ID) {
    throw new WatcherConfigurationError(
      `Watcher expected chain ${env.QDAY_CHAIN_ID} but the RPC reports ${chainId}.`,
    );
  }

  const token = tokenAddress();
  const code = await chain.getCode(token);
  if (!code || code === "0x") {
    throw new WatcherConfigurationError(`No contract code at token address ${token}.`);
  }

  const [symbol, decimals] = await Promise.all([
    chain.getTokenSymbol(token),
    chain.getTokenDecimals(token),
  ]);
  if (symbol !== env.QDAY_TOKEN_SYMBOL) {
    throw new WatcherConfigurationError(
      `Token symbol mismatch: expected ${env.QDAY_TOKEN_SYMBOL}, got ${symbol}.`,
    );
  }
  if (decimals !== env.QDAY_TOKEN_DECIMALS) {
    throw new WatcherConfigurationError(
      `Token decimals mismatch: expected ${env.QDAY_TOKEN_DECIMALS}, got ${decimals}.`,
    );
  }

  verifiedChains.add(chain);
}

/**
 * One bounded, idempotent watcher pass. Safe to call repeatedly: every write is
 * keyed by the unique `(chainId, txHash, logIndex)` observation, and invoice
 * transitions only happen from `PENDING`.
 */
export async function runWatcherOnce(
  chain: PaymentChain,
  options: WatcherOptions = {},
): Promise<WatcherRunResult> {
  const now = options.now?.() ?? new Date();
  await verifyChainConfig(chain);

  const latest = await chain.getBlockNumber();
  const reorged = await detectReorgs(chain, latest, now);
  const confirmed = await confirmSubmitted(chain, latest, now);
  const observed = await scanTransfers(chain, latest, now);
  const expired = await expireOverdueInvoices(now);

  return {
    latestBlock: latest.toString(),
    observed,
    confirmed,
    reorged,
    expired,
  };
}

async function ensureCursor(latest: bigint) {
  const lookback = BigInt(env.QDAY_WATCHER_START_LOOKBACK_BLOCKS);
  const start = latest > lookback ? latest - lookback : 0n;
  return prisma.paymentWatcherCursor.upsert({
    where: { chainId: env.QDAY_CHAIN_ID },
    create: {
      chainId: env.QDAY_CHAIN_ID,
      lastProcessedBlock: start === 0n ? 0n : start - 1n,
    },
    update: {},
  });
}

async function scanTransfers(chain: PaymentChain, latest: bigint, now: Date): Promise<number> {
  const cursor = await ensureCursor(latest);
  const from = cursor.lastProcessedBlock + 1n;
  if (from > latest) return 0;

  const openInvoices = await prisma.invoice.findMany({
    where: {
      chainId: env.QDAY_CHAIN_ID,
      status: "PENDING",
      expiresAt: { gt: now },
      tokenAddress: { equals: tokenAddress(), mode: "insensitive" },
    },
    select: { merchantAddressLower: true },
  });
  const recipients = [...new Set(openInvoices.map((invoice) => invoice.merchantAddressLower))];

  let observed = 0;
  if (recipients.length > 0) {
    for (let chunkFrom = from; chunkFrom <= latest; chunkFrom += MAX_LOG_BLOCK_RANGE) {
      const chunkTo =
        chunkFrom + MAX_LOG_BLOCK_RANGE - 1n > latest
          ? latest
          : chunkFrom + MAX_LOG_BLOCK_RANGE - 1n;
      const logs = await chain.getTransferLogs(chunkFrom, chunkTo, tokenAddress(), recipients);
      for (const log of logs) {
        if (await handleTransferLog(chain, log, latest, now)) observed += 1;
      }
    }
  }

  // Only advance the cursor after every batch completed successfully. If any
  // getLogs/processing call threw above, the cursor stays put so the next run
  // retries the same range (idempotent because observations are unique).
  const latestHash = await chain.getBlockHash(latest);
  await prisma.paymentWatcherCursor.update({
    where: { chainId: env.QDAY_CHAIN_ID },
    data: { lastProcessedBlock: latest, lastProcessedBlockHash: latestHash },
  });

  return observed;
}

/**
 * Records a transfer that no single invoice could claim. The unique
 * `(chainId, txHash, logIndex)` key makes repeated scans idempotent, and the
 * row is a terminal state for automatic matching: once observed here, the log
 * is never assigned to an invoice without operator review.
 */
async function recordUnmatchedTransfer(
  log: TransferLog,
  reason: "NO_MATCH" | "AMBIGUOUS",
  candidateInvoiceIds: string[],
): Promise<void> {
  const key = {
    chainId: env.QDAY_CHAIN_ID,
    txHash: log.txHash,
    logIndex: log.logIndex,
  } as const;

  const evidence = {
    tokenAddress: tokenAddress(),
    fromAddress: log.from,
    toAddress: log.to,
    amountBaseUnits: log.value.toString(),
    blockNumber: log.blockNumber,
    blockHash: log.blockHash,
    reason,
    candidateInvoiceIds,
  };

  await prisma.unmatchedTransfer
    .upsert({
      where: { chainId_txHash_logIndex: key },
      create: { ...key, ...evidence, resolvedAt: null },
      // Re-observing the same log refreshes the evidence but never changes a
      // terminal decision back into a payable one.
      update: evidence,
    })
    .catch((error: unknown) => {
      // A concurrent scan may have inserted the same unique observation.
      if (!isPrismaUniqueViolation(error)) throw error;
    });

  logger.warn(
    { txHash: log.txHash, logIndex: log.logIndex, reason, candidateInvoiceIds },
    reason === "AMBIGUOUS"
      ? "Ambiguous payment match: multiple open invoices share recipient and amount"
      : "Unmatched payment transfer: no open invoice matches recipient and amount",
  );
}

async function handleTransferLog(
  chain: PaymentChain,
  log: TransferLog,
  latest: bigint,
  now: Date,
): Promise<boolean> {
  if (log.value <= 0n) return false;

  // A transfer carries no invoice reference. The only safe match is exactly
  // one open invoice sharing this recipient, chain, token, and exact amount.
  // Anything else is evidence for review, never an assignment.
  const transactionKey = {
    chainId_txHash_logIndex: {
      chainId: env.QDAY_CHAIN_ID,
      txHash: log.txHash,
      logIndex: log.logIndex,
    },
  } as const;

  const existing = await prisma.chainTransaction.findUnique({ where: transactionKey });

  // Confirmed and reverted logs are terminal: re-observing them must not move
  // money or duplicate events. REORGED rows are deliberately not terminal,
  // because a replacement chain may re-include the same transaction.
  if (existing?.state === "CONFIRMED" || existing?.state === "FAILED") return false;

  if (!existing) {
    // Fail closed on a log that was already recorded as unmatched. Even if the
    // candidate set has since become unique, an earlier ambiguity decision is
    // only reversible by an operator.
    const priorEvidence = await prisma.unmatchedTransfer.findUnique({
      where: { chainId_txHash_logIndex: transactionKey.chainId_txHash_logIndex },
      select: { id: true },
    });
    if (priorEvidence) {
      await prisma.unmatchedTransfer.update({
        where: { id: priorEvidence.id },
        data: {
          tokenAddress: tokenAddress(),
          fromAddress: log.from,
          toAddress: log.to,
          amountBaseUnits: log.value.toString(),
          blockNumber: log.blockNumber,
          blockHash: log.blockHash,
        },
      });
      return false;
    }

    const candidates = await prisma.invoice.findMany({
      where: {
        chainId: env.QDAY_CHAIN_ID,
        status: "PENDING",
        expiresAt: { gt: now },
        tokenAddress: { equals: tokenAddress(), mode: "insensitive" },
        amountBaseUnits: log.value.toString(),
        merchantAddressLower: log.to.toLowerCase(),
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 2,
      select: { id: true },
    });

    if (candidates.length === 0) {
      await recordUnmatchedTransfer(log, "NO_MATCH", []);
      return true;
    }
    if (candidates.length > 1) {
      await recordUnmatchedTransfer(
        log,
        "AMBIGUOUS",
        candidates.map((candidate) => candidate.id),
      );
      return true;
    }

    const status = await chain.getTransactionStatus(log.txHash);
    const confirmations = Number(latest - log.blockNumber + 1n);
    const nextState =
      status === "reverted"
        ? "FAILED"
        : status === "success" && confirmations >= CONFIRMATIONS_REQUIRED
          ? "CONFIRMED"
          : "SUBMITTED";

    try {
      await prisma.$transaction(async (tx) => {
        await tx.chainTransaction.create({
          data: {
            invoiceId: candidates[0]!.id,
            chainId: env.QDAY_CHAIN_ID,
            txHash: log.txHash,
            logIndex: log.logIndex,
            fromAddress: log.from,
            toAddress: log.to,
            amountBaseUnits: log.value.toString(),
            blockNumber: log.blockNumber,
            blockHash: log.blockHash,
            confirmations,
            state: nextState,
            confirmedAt: nextState === "CONFIRMED" ? now : null,
          },
        });
        await tx.invoiceEvent.create({
          data: {
            invoiceId: candidates[0]!.id,
            type: "PAYMENT_SUBMITTED",
            actorType: "SYSTEM",
            metadata: {
              txHash: log.txHash,
              logIndex: log.logIndex,
              state: nextState,
            },
          },
        });
      });
    } catch (error) {
      // A concurrent pass may have inserted the same observation first. Reuse
      // that row rather than creating a second payment record.
      if (!isPrismaUniqueViolation(error)) throw error;
      const raced = await prisma.chainTransaction.findUnique({ where: transactionKey });
      if (!raced) throw error;
      if (raced.state === "CONFIRMED" || raced.state === "FAILED") return false;
      await updateObservedTransaction(raced.id, log, latest, now, chain);
      return true;
    }

    if (nextState === "CONFIRMED") {
      await markInvoicePaid(candidates[0]!.id, log, confirmations, now);
    }
    return true;
  }

  // An observed transaction already owns its invoice. Never re-derive the
  // match: that is how a re-scan could silently credit a different invoice.
  await updateObservedTransaction(existing.id, log, latest, now, chain);
  return true;
}

/**
 * Advances an already-recorded observation. The invoice link is immutable; only
 * block position, confirmations, and state can change. `markInvoicePaid` still
 * requires `PENDING`, so expired/cancelled invoices can never be settled here.
 */
async function updateObservedTransaction(
  transactionId: string,
  log: TransferLog,
  latest: bigint,
  now: Date,
  chain: PaymentChain,
): Promise<void> {
  const status = await chain.getTransactionStatus(log.txHash);
  const confirmations = Number(latest - log.blockNumber + 1n);
  const nextState =
    status === "reverted"
      ? "FAILED"
      : status === "success" && confirmations >= CONFIRMATIONS_REQUIRED
        ? "CONFIRMED"
        : "SUBMITTED";

  const updated = await prisma.chainTransaction.update({
    where: { id: transactionId },
    data: {
      confirmations,
      state: nextState,
      blockNumber: log.blockNumber,
      blockHash: log.blockHash,
      confirmedAt: nextState === "CONFIRMED" ? now : null,
    },
    select: { invoiceId: true },
  });

  if (nextState === "CONFIRMED") {
    await markInvoicePaid(updated.invoiceId, log, confirmations, now);
  }
}

async function confirmSubmitted(chain: PaymentChain, latest: bigint, now: Date): Promise<number> {
  const pending = await prisma.chainTransaction.findMany({
    where: { chainId: env.QDAY_CHAIN_ID, state: "SUBMITTED" },
    select: {
      id: true,
      invoiceId: true,
      txHash: true,
      logIndex: true,
      fromAddress: true,
      toAddress: true,
      amountBaseUnits: true,
      blockNumber: true,
      blockHash: true,
    },
  });

  let confirmed = 0;
  for (const transaction of pending) {
    const currentHash = await chain.getBlockHash(transaction.blockNumber);
    // `null` means the head is temporarily unavailable (RPC failure), not a
    // reorg. Never change payment state on an unknown block hash.
    if (currentHash !== null && currentHash !== transaction.blockHash) {
      await handleReorg(transaction, now);
      continue;
    }

    const status = await chain.getTransactionStatus(transaction.txHash);
    if (status === null) continue;

    if (status === "reverted") {
      await prisma.chainTransaction.update({
        where: { id: transaction.id },
        data: { state: "FAILED", confirmations: 0 },
      });
      continue;
    }

    const confirmations = Number(latest - transaction.blockNumber + 1n);
    if (confirmations >= CONFIRMATIONS_REQUIRED) {
      await prisma.chainTransaction.update({
        where: { id: transaction.id },
        data: { state: "CONFIRMED", confirmations, confirmedAt: now },
      });
      await markInvoicePaid(
        transaction.invoiceId,
        {
          txHash: transaction.txHash as TransferLog["txHash"],
          logIndex: transaction.logIndex,
          from: transaction.fromAddress as TransferLog["from"],
          to: transaction.toAddress as TransferLog["to"],
          value: BigInt(transaction.amountBaseUnits),
          blockNumber: transaction.blockNumber,
          blockHash: transaction.blockHash as TransferLog["blockHash"],
        },
        confirmations,
        now,
      );
      confirmed += 1;
    } else {
      await prisma.chainTransaction.update({
        where: { id: transaction.id },
        data: { confirmations },
      });
    }
  }

  return confirmed;
}

async function markInvoicePaid(
  invoiceId: string,
  log: TransferLog,
  confirmations: number,
  now: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.invoice.updateMany({
      where: { id: invoiceId, status: "PENDING" },
      data: {
        status: "PAID",
        txHash: log.txHash,
        paidAt: now,
        payerAddress: log.from,
        confirmations,
      },
    });
    if (updated.count !== 1) return;

    await tx.invoiceEvent.create({
      data: {
        invoiceId,
        type: "PAYMENT_CONFIRMED",
        actorType: "SYSTEM",
        metadata: {
          txHash: log.txHash,
          logIndex: log.logIndex,
          blockNumber: log.blockNumber.toString(),
          confirmations,
        },
      },
    });
  });
}

interface ObservedTransaction {
  id: string;
  invoiceId: string;
  txHash: string;
  logIndex: number;
  fromAddress: string;
  toAddress: string;
  amountBaseUnits: string;
  blockNumber: bigint;
  blockHash: string;
}

async function detectReorgs(chain: PaymentChain, latest: bigint, now: Date): Promise<number> {
  const window = BigInt(env.QDAY_WATCHER_REORG_WINDOW_BLOCKS);
  const from = latest > window ? latest - window : 0n;

  const recent = await prisma.chainTransaction.findMany({
    where: {
      chainId: env.QDAY_CHAIN_ID,
      state: { in: ["SUBMITTED", "CONFIRMED"] },
      blockNumber: { gte: from },
    },
    select: {
      id: true,
      invoiceId: true,
      txHash: true,
      logIndex: true,
      fromAddress: true,
      toAddress: true,
      amountBaseUnits: true,
      blockNumber: true,
      blockHash: true,
    },
  });

  let reorged = 0;
  for (const transaction of recent) {
    const currentHash = await chain.getBlockHash(transaction.blockNumber);
    if (currentHash !== null && currentHash !== transaction.blockHash) {
      await handleReorg(transaction, now);
      reorged += 1;
    }
  }
  return reorged;
}

async function handleReorg(transaction: ObservedTransaction, now: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.chainTransaction.update({
      where: { id: transaction.id },
      data: { state: "REORGED", confirmations: 0 },
    });

    const invoice = await tx.invoice.findUnique({
      where: { id: transaction.invoiceId },
      select: { id: true, status: true, txHash: true },
    });
    if (!invoice) return;

    if (invoice.status === "PAID" && invoice.txHash === transaction.txHash) {
      await tx.invoice.updateMany({
        where: { id: invoice.id, status: "PAID" },
        data: {
          status: "PENDING",
          txHash: null,
          paidAt: null,
          payerAddress: null,
          confirmations: 0,
        },
      });
    }

    await tx.invoiceEvent.create({
      data: {
        invoiceId: transaction.invoiceId,
        type: "PAYMENT_REORG_REVIEW",
        actorType: "SYSTEM",
        metadata: {
          txHash: transaction.txHash,
          logIndex: transaction.logIndex,
          blockNumber: transaction.blockNumber.toString(),
          observedAt: now.toISOString(),
        },
      },
    });
  });

  // Rewind the cursor so the next pass re-reads the reorged range.
  const rewindTo = transaction.blockNumber > 0n ? transaction.blockNumber - 1n : 0n;
  await prisma.paymentWatcherCursor.updateMany({
    where: {
      chainId: env.QDAY_CHAIN_ID,
      lastProcessedBlock: { gte: transaction.blockNumber },
    },
    data: { lastProcessedBlock: rewindTo },
  });
}

/**
 * PENDING -> EXPIRED when the deadline passes. Invoices with an observed but
 * unconfirmed transfer are deliberately left PENDING for operator review
 * instead of being terminally expired while money may be in flight.
 */
export async function expireOverdueInvoices(now = new Date()): Promise<number> {
  const overdue = await prisma.invoice.findMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
    select: {
      id: true,
      transactions: { where: { state: "SUBMITTED" }, select: { id: true }, take: 1 },
    },
  });

  let expired = 0;
  for (const invoice of overdue) {
    if (invoice.transactions.length > 0) continue;
    await prisma.$transaction(async (tx) => {
      const updated = await tx.invoice.updateMany({
        where: { id: invoice.id, status: "PENDING" },
        data: { status: "EXPIRED" },
      });
      if (updated.count !== 1) return;
      await tx.invoiceEvent.create({
        data: {
          invoiceId: invoice.id,
          type: "EXPIRED",
          actorType: "SYSTEM",
          metadata: { expiredAt: now.toISOString() },
        },
      });
      expired += 1;
    });
  }
  return expired;
}

/** Runs the periodic system jobs (expiry + challenge retention). */
export async function runSystemJobsOnce(now = new Date()): Promise<{
  expired: number;
  purgedChallenges: number;
}> {
  const expired = await expireOverdueInvoices(now);
  const purgedChallenges = await purgeExpiredWalletChallenges(now);
  return { expired, purgedChallenges };
}

export interface SystemJobOptions {
  /** Injectable for tests; defaults to the real database-backed job. */
  runOnce?: () => Promise<{ expired: number; purgedChallenges: number }>;
  intervalMs?: number;
  logger?: Pick<typeof logger, "info" | "error">;
}

export interface SystemJobsHandle {
  stop(): Promise<void>;
}

let activeSystemJobs: SystemJobsHandle | null = null;

/**
 * Starts the periodic system jobs at most once per process.
 *
 * `stop()` clears the interval and awaits any in-flight tick, so callers can
 * guarantee that no job queries the database after Prisma is disconnected.
 */
export function startSystemJobs(options: SystemJobOptions = {}): SystemJobsHandle {
  if (activeSystemJobs) return activeSystemJobs;

  const runOnce = options.runOnce ?? (() => runSystemJobsOnce());
  const intervalMs = options.intervalMs ?? env.INVOICE_EXPIRY_JOB_INTERVAL_MS;
  const log = options.logger ?? logger;

  let timer: NodeJS.Timeout | null = null;
  let inFlight: Promise<void> | null = null;
  let stopped = false;

  const tick = (): void => {
    if (stopped || inFlight) return;

    inFlight = Promise.resolve()
      .then(() => runOnce())
      .then((result) => {
        if (result.expired > 0 || result.purgedChallenges > 0) {
          log.info(result, "Phase Two system jobs completed");
        }
      })
      .catch((error: unknown) => {
        log.error({ err: error }, "Phase Two system jobs failed");
      })
      .finally(() => {
        inFlight = null;
      });
  };

  const handle: SystemJobsHandle = {
    async stop() {
      stopped = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      await inFlight;
      if (activeSystemJobs === handle) activeSystemJobs = null;
    },
  };

  activeSystemJobs = handle;
  tick();
  timer = setInterval(tick, intervalMs);
  timer.unref();
  return handle;
}
