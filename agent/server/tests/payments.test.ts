import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAddress, type Address, type Hash } from "viem";
import { env } from "../src/config/env.js";
import { prisma } from "../src/database/prisma.js";
import {
  expireOverdueInvoices,
  MAX_LOG_BLOCK_RANGE,
  runWatcherOnce,
  verifyChainConfig,
} from "../src/modules/payments/payments.service.js";
import {
  type PaymentChain,
  type TransferLog,
  WatcherConfigurationError,
} from "../src/modules/payments/payments.types.js";
import { resetDatabase, signedInUser } from "./helpers.js";
import {
  createBusinessFor,
  createInvoiceFor,
  linkWallet,
  newAccount,
  TEST_CHAIN_ID,
} from "./phase-two-helpers.js";

beforeEach(resetDatabase);

const CONFIRMATIONS = env.QDAY_CONFIRMATIONS_REQUIRED;

function hashFor(blockNumber: bigint): Hash {
  return `0x${blockNumber.toString(16).padStart(64, "0")}` as Hash;
}

function makeLog(overrides: Partial<TransferLog> = {}): TransferLog {
  return {
    txHash: `0x${"ab".repeat(32)}` as Hash,
    logIndex: 0,
    from: `0x${"11".repeat(20)}` as Address,
    to: `0x${"22".repeat(20)}` as Address,
    value: 125_000_000n,
    blockNumber: 100n,
    blockHash: hashFor(100n),
    ...overrides,
  };
}

/**
 * Deterministic in-memory chain. Every branch the watcher cares about
 * (confirmations, reorgs, failed receipts, RPC outages) is a field, so the
 * suite never touches a network.
 */
class FakeChain implements PaymentChain {
  chainId = TEST_CHAIN_ID;
  latest = 100n;
  logs: TransferLog[] = [];
  blockHashes = new Map<bigint, Hash>();
  unavailableBlockHashes = new Set<bigint>();
  code: string | null = "0x60006000";
  symbol = env.QDAY_TOKEN_SYMBOL;
  decimals = env.QDAY_TOKEN_DECIMALS;
  txStatus: "success" | "reverted" | null = "success";
  failBlockNumber = false;
  filterRecipients = true;
  lastRange: { from: bigint; to: bigint } | null = null;
  ranges: Array<{ from: bigint; to: bigint }> = [];
  observedRecipients: string[] = [];
  observedTokenAddresses: string[] = [];
  failOnRangeFrom?: bigint;
  getLogsCalls = 0;

  async getChainId(): Promise<number> {
    return this.chainId;
  }

  async getBlockNumber(): Promise<bigint> {
    if (this.failBlockNumber) throw new Error("RPC unavailable");
    return this.latest;
  }

  async getBlockHash(blockNumber: bigint): Promise<string | null> {
    if (this.unavailableBlockHashes.has(blockNumber)) return null;
    return this.blockHashes.get(blockNumber) ?? hashFor(blockNumber);
  }

  async getCode(): Promise<string | null> {
    return this.code;
  }

  async getTokenSymbol(): Promise<string> {
    return this.symbol;
  }

  async getTokenDecimals(): Promise<number> {
    return this.decimals;
  }

  async getTransferLogs(
    fromBlock: bigint,
    toBlock: bigint,
    tokenAddress: string,
    recipients: string[],
  ): Promise<TransferLog[]> {
    this.getLogsCalls += 1;
    this.lastRange = { from: fromBlock, to: toBlock };
    this.ranges.push({ from: fromBlock, to: toBlock });
    this.observedRecipients = recipients;
    this.observedTokenAddresses.push(tokenAddress);
    if (this.failOnRangeFrom !== undefined && fromBlock === this.failOnRangeFrom) {
      throw new Error(`RPC unavailable for range ${fromBlock}-${toBlock}`);
    }
    return this.logs.filter((log) => {
      if (log.blockNumber < fromBlock || log.blockNumber > toBlock) return false;
      if (!this.filterRecipients) return true;
      return recipients.includes(log.to.toLowerCase());
    });
  }

  async getTransactionStatus(): Promise<"success" | "reverted" | null> {
    return this.txStatus;
  }
}

async function setupInvoice(overrides: Record<string, unknown> = {}) {
  const { agent, credentials } = await signedInUser();
  const business = await createBusinessFor(agent, credentials.csrf);
  const account = newAccount();
  const wallet = await linkWallet(agent, credentials.csrf, business.id, account);
  const invoice = await createInvoiceFor(
    agent,
    credentials.csrf,
    business.id,
    wallet.id,
    overrides,
  );
  return { agent, credentials, business, account, wallet, invoice };
}

function matchingLog(walletAddress: string, overrides: Partial<TransferLog> = {}): TransferLog {
  return makeLog({
    to: walletAddress.toLowerCase() as Address,
    value: 125_000_000n,
    ...overrides,
  });
}

/**
 * The payable-key index now prevents two indistinguishable PENDING invoices,
 * but legacy rows could predate it. This stubs only the candidate lookup so the
 * watcher's fail-closed branch can be exercised against real writes.
 */
function stubAmbiguousCandidates(...invoiceIds: string[]) {
  const original = prisma.invoice.findMany.bind(prisma.invoice);
  return vi.spyOn(prisma.invoice, "findMany").mockImplementation(((args: {
    where?: { amountBaseUnits?: unknown };
  }) => {
    if (args?.where?.amountBaseUnits !== undefined) {
      return Promise.resolve(invoiceIds.map((id) => ({ id })));
    }
    return original(args as never);
  }) as never);
}

describe("M6: payment watcher", () => {
  it("records a transfer as SUBMITTED but only marks the invoice PAID at the confirmation threshold", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.logs = [matchingLog(wallet.addressChecksum)];

    const first = await runWatcherOnce(chain);
    expect(first.observed).toBe(1);
    expect(first.confirmed).toBe(0);

    let stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
    expect(stored.txHash).toBeNull();
    expect(stored.confirmations).toBe(0);

    let transaction = await prisma.chainTransaction.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(transaction.state).toBe("SUBMITTED");
    expect(transaction.amountBaseUnits).toBe("125000000");

    const submittedEvent = await prisma.invoiceEvent.findFirst({
      where: { invoiceId: invoice.id, type: "PAYMENT_SUBMITTED" },
    });
    expect(submittedEvent).not.toBeNull();

    // Advance to exactly the configured number of confirmations.
    chain.latest = 100n + BigInt(CONFIRMATIONS - 1);
    const second = await runWatcherOnce(chain);
    expect(second.confirmed).toBe(1);

    stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PAID");
    expect(stored.txHash).toBe(chain.logs[0]!.txHash);
    expect(stored.paidAt).not.toBeNull();
    expect(stored.payerAddress?.toLowerCase()).toBe(chain.logs[0]!.from.toLowerCase());
    expect(stored.confirmations).toBe(CONFIRMATIONS);

    transaction = await prisma.chainTransaction.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(transaction.state).toBe("CONFIRMED");

    const confirmedEvent = await prisma.invoiceEvent.findFirst({
      where: { invoiceId: invoice.id, type: "PAYMENT_CONFIRMED" },
    });
    expect(confirmedEvent).not.toBeNull();
  });

  it("records a transfer whose amount does not match as NO_MATCH evidence and never pays", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 200n;
    chain.logs = [matchingLog(wallet.addressChecksum, { value: 124_999_999n })];

    const result = await runWatcherOnce(chain);
    expect(result.observed).toBe(1);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
    expect(await prisma.chainTransaction.count()).toBe(0);

    const evidence = await prisma.unmatchedTransfer.findFirstOrThrow();
    expect(evidence.reason).toBe("NO_MATCH");
    expect(evidence.amountBaseUnits).toBe("124999999");
    expect(evidence.candidateInvoiceIds).toEqual([]);
  });

  it("records and never assigns a transfer to an unrelated recipient", async () => {
    const { invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 200n;
    chain.filterRecipients = false;
    chain.logs = [
      makeLog({
        to: `0x${"33".repeat(20)}` as Address,
        value: 125_000_000n,
        blockNumber: 150n,
        blockHash: hashFor(150n),
      }),
    ];

    const result = await runWatcherOnce(chain);
    expect(result.observed).toBe(1);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
    expect(await prisma.chainTransaction.count()).toBe(0);
    expect((await prisma.unmatchedTransfer.findFirstOrThrow()).reason).toBe("NO_MATCH");
  });

  it("queries transfer logs only for the configured tUSD8 contract", async () => {
    await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 2_500n;

    await runWatcherOnce(chain);

    expect(chain.observedTokenAddresses).toHaveLength(3);
    for (const token of chain.observedTokenAddresses) {
      expect(token).toBe(getAddress(env.QDAY_TOKEN_ADDRESS));
    }
  });

  it("never pays an invoice whose token contract is not tUSD8", async () => {
    const { wallet, invoice } = await setupInvoice();
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { tokenAddress: `0x${"99".repeat(20)}` },
    });

    const chain = new FakeChain();
    chain.latest = 200n;
    chain.logs = [matchingLog(wallet.addressChecksum)];

    const result = await runWatcherOnce(chain);

    // The invoice is not a tUSD8 payable target, so its recipient is never
    // queried and no transfer can be matched to it.
    expect(result.observed).toBe(0);
    expect(chain.getLogsCalls).toBe(0);
    expect(await prisma.chainTransaction.count()).toBe(0);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PENDING",
    );
  });

  it("records a reverted transfer as FAILED and never pays the invoice", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 200n;
    chain.txStatus = "reverted";
    chain.logs = [matchingLog(wallet.addressChecksum)];

    const result = await runWatcherOnce(chain);
    expect(result.observed).toBe(1);

    const transaction = await prisma.chainTransaction.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(transaction.state).toBe("FAILED");

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
    expect(stored.txHash).toBeNull();
  });

  it("is idempotent when the same log is observed again", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 200n;
    chain.logs = [matchingLog(wallet.addressChecksum)];

    await runWatcherOnce(chain);
    await runWatcherOnce(chain);
    await runWatcherOnce(chain);

    expect(await prisma.chainTransaction.count({ where: { invoiceId: invoice.id } })).toBe(1);
    expect(
      await prisma.invoiceEvent.count({
        where: { invoiceId: invoice.id, type: "PAYMENT_CONFIRMED" },
      }),
    ).toBe(1);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PAID");
  });

  it("reverts a PAID invoice to PENDING when a confirmed block is reorged out", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 210n;
    chain.logs = [
      matchingLog(wallet.addressChecksum, {
        blockNumber: 195n,
        blockHash: hashFor(195n),
      }),
    ];

    await runWatcherOnce(chain);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PAID",
    );

    // The block that carried the transfer is replaced and the log disappears.
    chain.blockHashes.set(195n, `0x${"ff".repeat(32)}` as Hash);
    chain.logs = [];

    const result = await runWatcherOnce(chain);
    expect(result.reorged).toBe(1);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
    expect(stored.txHash).toBeNull();
    expect(stored.paidAt).toBeNull();

    const transaction = await prisma.chainTransaction.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(transaction.state).toBe("REORGED");

    expect(
      await prisma.invoiceEvent.count({
        where: { invoiceId: invoice.id, type: "PAYMENT_REORG_REVIEW" },
      }),
    ).toBe(1);

    // The cursor rewound before the scan so the replacement range was re-read.
    expect(chain.lastRange?.from).toBe(195n);
  });

  it("does not treat an unavailable block hash as a reorg", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 210n;
    chain.logs = [
      matchingLog(wallet.addressChecksum, {
        blockNumber: 195n,
        blockHash: hashFor(195n),
      }),
    ];

    await runWatcherOnce(chain);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PAID",
    );

    // The RPC cannot answer for the block; that is not evidence of a reorg.
    chain.unavailableBlockHashes.add(195n);
    chain.logs = [];
    const result = await runWatcherOnce(chain);

    expect(result.reorged).toBe(0);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PAID",
    );
    const transaction = await prisma.chainTransaction.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(transaction.state).toBe("CONFIRMED");
  });

  it("leaves state untouched when the RPC fails", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.logs = [matchingLog(wallet.addressChecksum)];
    chain.failBlockNumber = true;

    await expect(runWatcherOnce(chain)).rejects.toThrow(/RPC unavailable/);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
    expect(await prisma.chainTransaction.count()).toBe(0);
  });

  it.each([
    ["chain ID", { chainId: 1 }, /chain 44005/i],
    ["missing code", { code: "0x" }, /no contract code/i],
    ["token symbol", { symbol: "USDC" }, /symbol mismatch/i],
    ["token decimals", { decimals: 18 }, /decimals mismatch/i],
  ])(
    "refuses to process events when the %s does not match config",
    async (_label, patch, error) => {
      const chain = new FakeChain();
      Object.assign(chain, patch);

      await expect(verifyChainConfig(chain)).rejects.toThrow(WatcherConfigurationError);
      await expect(verifyChainConfig(chain)).rejects.toThrow(error);
      expect(await prisma.chainTransaction.count()).toBe(0);
    },
  );

  it("never chooses between two indistinguishable open invoices", async () => {
    const { agent, credentials, business, wallet, invoice: older } = await setupInvoice();
    const newer = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id, {
      amountBaseUnits: "125000001",
    });

    const spy = stubAmbiguousCandidates(older.id, newer.id);
    try {
      const chain = new FakeChain();
      chain.latest = 200n;
      chain.logs = [matchingLog(wallet.addressChecksum)];

      const result = await runWatcherOnce(chain);
      expect(result.observed).toBe(1);
    } finally {
      spy.mockRestore();
    }

    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: older.id } })).status).toBe(
      "PENDING",
    );
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: newer.id } })).status).toBe(
      "PENDING",
    );
    expect(await prisma.chainTransaction.count()).toBe(0);

    const evidence = await prisma.unmatchedTransfer.findFirstOrThrow();
    expect(evidence.reason).toBe("AMBIGUOUS");
    expect(evidence.candidateInvoiceIds.sort()).toEqual([older.id, newer.id].sort());
  });

  it("keeps an ambiguous transfer fail-closed even after only one candidate remains", async () => {
    const { agent, credentials, business, wallet, invoice: older } = await setupInvoice();
    const newer = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id, {
      amountBaseUnits: "125000001",
    });

    const chain = new FakeChain();
    chain.latest = 200n;
    chain.logs = [matchingLog(wallet.addressChecksum)];

    const spy = stubAmbiguousCandidates(older.id, newer.id);
    try {
      await runWatcherOnce(chain);
    } finally {
      spy.mockRestore();
    }

    // An operator cancels one invoice, leaving a single plausible match.
    await prisma.invoice.update({ where: { id: newer.id }, data: { status: "CANCELLED" } });

    // Force the watcher to re-read the same range.
    await prisma.paymentWatcherCursor.update({
      where: { chainId: env.QDAY_CHAIN_ID },
      data: { lastProcessedBlock: 0n },
    });
    await runWatcherOnce(chain);

    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: older.id } })).status).toBe(
      "PENDING",
    );
    expect(await prisma.chainTransaction.count()).toBe(0);
    expect(await prisma.unmatchedTransfer.count()).toBe(1);
  });

  it("records unmatched evidence once across repeated scans", async () => {
    const { wallet } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 200n;
    chain.logs = [matchingLog(wallet.addressChecksum, { value: 999n })];

    await runWatcherOnce(chain);

    // Rewind the cursor so the exact same log is scanned again.
    await prisma.paymentWatcherCursor.update({
      where: { chainId: env.QDAY_CHAIN_ID },
      data: { lastProcessedBlock: 0n },
    });
    await runWatcherOnce(chain);

    expect(await prisma.unmatchedTransfer.count()).toBe(1);
    expect(await prisma.unmatchedTransfer.findFirstOrThrow()).toMatchObject({
      reason: "NO_MATCH",
      amountBaseUnits: "999",
    });
  });

  it("leaves a transfer SUBMITTED while the receipt is unavailable, then confirms it", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 100n;
    chain.txStatus = null;
    chain.logs = [matchingLog(wallet.addressChecksum)];

    await runWatcherOnce(chain);

    const transaction = await prisma.chainTransaction.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(transaction.state).toBe("SUBMITTED");
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PENDING",
    );

    chain.txStatus = "success";
    chain.latest = 100n + BigInt(CONFIRMATIONS - 1);
    await runWatcherOnce(chain);

    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PAID",
    );
  });

  it("does not settle an expired invoice whose transfer later confirms", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 100n;
    chain.logs = [matchingLog(wallet.addressChecksum)];

    await runWatcherOnce(chain);
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: "EXPIRED", expiresAt: new Date(Date.now() - 60_000) },
    });

    chain.latest = 100n + BigInt(CONFIRMATIONS - 1);
    await runWatcherOnce(chain);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("EXPIRED");
    expect(stored.txHash).toBeNull();
    const transaction = await prisma.chainTransaction.findFirstOrThrow({
      where: { invoiceId: invoice.id },
    });
    expect(transaction.state).toBe("CONFIRMED");
  });

  it("does not settle a cancelled invoice whose transfer later confirms", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 100n;
    chain.logs = [matchingLog(wallet.addressChecksum)];

    await runWatcherOnce(chain);
    await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "CANCELLED" } });

    chain.latest = 100n + BigInt(CONFIRMATIONS - 1);
    await runWatcherOnce(chain);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("CANCELLED");
    expect(stored.txHash).toBeNull();
  });

  it("advances the cursor and resumes scanning from the next block", async () => {
    const { wallet, invoice } = await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 100n;

    await runWatcherOnce(chain);
    let cursor = await prisma.paymentWatcherCursor.findUniqueOrThrow({
      where: { chainId: env.QDAY_CHAIN_ID },
    });
    expect(cursor.lastProcessedBlock).toBe(100n);

    chain.latest = 120n;
    chain.logs = [
      matchingLog(wallet.addressChecksum, {
        blockNumber: 105n,
        blockHash: hashFor(105n),
      }),
    ];

    await runWatcherOnce(chain);
    expect(chain.lastRange).toEqual({ from: 101n, to: 120n });

    cursor = await prisma.paymentWatcherCursor.findUniqueOrThrow({
      where: { chainId: env.QDAY_CHAIN_ID },
    });
    expect(cursor.lastProcessedBlock).toBe(120n);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PAID",
    );
  });

  it("starts from the configured lookback on the first pass", async () => {
    await setupInvoice();
    const chain = new FakeChain();
    chain.latest = 1_000n;

    await runWatcherOnce(chain);

    const expectedStart =
      chain.latest > BigInt(env.QDAY_WATCHER_START_LOOKBACK_BLOCKS)
        ? chain.latest - BigInt(env.QDAY_WATCHER_START_LOOKBACK_BLOCKS) + 1n
        : 1n;
    expect(chain.lastRange?.from).toBe(expectedStart);
  });
});

describe("M6: log-range batching", () => {
  it("splits a 5000-block scan into <=1000-block requests covering every block once", async () => {
    const { wallet, invoice } = await setupInvoice();
    await prisma.paymentWatcherCursor.create({
      data: {
        chainId: env.QDAY_CHAIN_ID,
        lastProcessedBlock: 100n,
        lastProcessedBlockHash: hashFor(100n),
      },
    });

    const chain = new FakeChain();
    chain.latest = 5_100n; // 101..5100 = 5000 blocks
    chain.logs = [
      matchingLog(wallet.addressChecksum, {
        blockNumber: 4_999n,
        blockHash: hashFor(4_999n),
      }),
    ];

    const result = await runWatcherOnce(chain);

    expect(result.observed).toBe(1);
    expect(chain.ranges).toHaveLength(5);
    expect(
      chain.ranges.map((range) => ({ from: range.from.toString(), to: range.to.toString() })),
    ).toEqual([
      { from: "101", to: "1100" },
      { from: "1101", to: "2100" },
      { from: "2101", to: "3100" },
      { from: "3101", to: "4100" },
      { from: "4101", to: "5100" },
    ]);
    for (const range of chain.ranges) {
      expect(range.to - range.from + 1n).toBeLessThanOrEqual(MAX_LOG_BLOCK_RANGE);
    }
    // No gaps or overlaps.
    expect(chain.ranges[0]!.from).toBe(101n);
    for (let i = 1; i < chain.ranges.length; i += 1) {
      expect(chain.ranges[i]!.from).toBe(chain.ranges[i - 1]!.to + 1n);
    }
    expect(chain.ranges.at(-1)!.to).toBe(chain.latest);

    const cursor = await prisma.paymentWatcherCursor.findUniqueOrThrow({
      where: { chainId: env.QDAY_CHAIN_ID },
    });
    expect(cursor.lastProcessedBlock).toBe(5_100n);
    // 5100 - 4999 + 1 = 102 confirmations, well above the required threshold.
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe(
      "PAID",
    );
  });

  it("handles a final partial batch without gaps", async () => {
    await setupInvoice();
    await prisma.paymentWatcherCursor.create({
      data: {
        chainId: env.QDAY_CHAIN_ID,
        lastProcessedBlock: 0n,
      },
    });

    const chain = new FakeChain();
    chain.latest = 2_501n; // 1..2501 = 2501 blocks

    await runWatcherOnce(chain);

    expect(
      chain.ranges.map((range) => ({ from: range.from.toString(), to: range.to.toString() })),
    ).toEqual([
      { from: "1", to: "1000" },
      { from: "1001", to: "2000" },
      { from: "2001", to: "2501" },
    ]);
    expect(chain.ranges.at(-1)!.to - chain.ranges.at(-1)!.from + 1n).toBe(501n);
    expect(chain.ranges[0]!.from).toBe(1n);
    for (let i = 1; i < chain.ranges.length; i += 1) {
      expect(chain.ranges[i]!.from).toBe(chain.ranges[i - 1]!.to + 1n);
    }
    expect(chain.ranges.at(-1)!.to).toBe(chain.latest);
  });

  it("does not advance the cursor when a later batch fails", async () => {
    const { wallet, invoice } = await setupInvoice();
    await prisma.paymentWatcherCursor.create({
      data: {
        chainId: env.QDAY_CHAIN_ID,
        lastProcessedBlock: 100n,
        lastProcessedBlockHash: hashFor(100n),
      },
    });

    const chain = new FakeChain();
    chain.latest = 3_100n; // 101..3100 = 3000 blocks => 3 batches
    chain.failOnRangeFrom = 2_101n; // fail the 3rd batch
    chain.txStatus = null; // keep the observed transfer SUBMITTED (receipt unavailable)
    chain.logs = [
      // This log is in the first batch and would be observed before the failure.
      matchingLog(wallet.addressChecksum, {
        txHash: `0x${"cc".repeat(32)}` as Hash,
        blockNumber: 500n,
        blockHash: hashFor(500n),
      }),
    ];

    await expect(runWatcherOnce(chain)).rejects.toThrow(/RPC unavailable for range 2101-3100/);

    const cursor = await prisma.paymentWatcherCursor.findUniqueOrThrow({
      where: { chainId: env.QDAY_CHAIN_ID },
    });
    expect(cursor.lastProcessedBlock).toBe(100n);

    // The log from the completed first batch was processed (idempotent writes),
    // but the cursor did not advance, so the whole range will be retried safely.
    expect(await prisma.chainTransaction.count({ where: { invoiceId: invoice.id } })).toBe(1);
    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
  });

  it("retries the same range safely after a mid-scan failure", async () => {
    const { wallet, invoice } = await setupInvoice();
    await prisma.paymentWatcherCursor.create({
      data: {
        chainId: env.QDAY_CHAIN_ID,
        lastProcessedBlock: 100n,
        lastProcessedBlockHash: hashFor(100n),
      },
    });

    const chain = new FakeChain();
    chain.latest = 3_100n;
    chain.failOnRangeFrom = 2_101n; // fail the 3rd batch
    chain.txStatus = null; // keep both observations SUBMITTED so invoice stays matchable
    chain.logs = [
      matchingLog(wallet.addressChecksum, {
        txHash: `0x${"dd".repeat(32)}` as Hash,
        blockNumber: 500n, // first batch: processed before the failure
        blockHash: hashFor(500n),
      }),
      matchingLog(wallet.addressChecksum, {
        txHash: `0x${"ee".repeat(32)}` as Hash,
        logIndex: 1,
        blockNumber: 2_500n, // third batch: never queried because batch failed first
        blockHash: hashFor(2_500n),
      }),
    ];

    await expect(runWatcherOnce(chain)).rejects.toThrow(/RPC unavailable/);

    // Fix the RPC and retry the same incomplete range.
    chain.failOnRangeFrom = undefined;
    chain.ranges = [];
    chain.getLogsCalls = 0;

    const result = await runWatcherOnce(chain);
    expect(result.observed).toBe(2); // first log re-observed idempotently, second is new
    expect(chain.ranges).toHaveLength(3);
    expect(chain.ranges[0]).toEqual({ from: 101n, to: 1100n });
    expect(chain.ranges[1]).toEqual({ from: 1101n, to: 2100n });
    expect(chain.ranges[2]).toEqual({ from: 2101n, to: 3100n });

    const cursor = await prisma.paymentWatcherCursor.findUniqueOrThrow({
      where: { chainId: env.QDAY_CHAIN_ID },
    });
    expect(cursor.lastProcessedBlock).toBe(3_100n);

    // The log processed before the failure was not duplicated on retry.
    expect(await prisma.chainTransaction.count({ where: { invoiceId: invoice.id } })).toBe(2);
    expect(
      await prisma.invoiceEvent.count({
        where: { invoiceId: invoice.id, type: "PAYMENT_SUBMITTED" },
      }),
    ).toBe(2);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
    expect(stored.txHash).toBeNull();
  });
});

describe("M6: invoice expiry", () => {
  it("expires an overdue PENDING invoice and records an event", async () => {
    const { invoice } = await setupInvoice();
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expired = await expireOverdueInvoices(new Date());
    expect(expired).toBe(1);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("EXPIRED");
    expect(
      await prisma.invoiceEvent.count({ where: { invoiceId: invoice.id, type: "EXPIRED" } }),
    ).toBe(1);
  });

  it("keeps an overdue invoice PENDING while a transfer is awaiting confirmation", async () => {
    const { invoice } = await setupInvoice();
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await prisma.chainTransaction.create({
      data: {
        invoiceId: invoice.id,
        chainId: env.QDAY_CHAIN_ID,
        txHash: `0x${"cd".repeat(32)}`,
        logIndex: 0,
        fromAddress: `0x${"11".repeat(20)}`,
        toAddress: `0x${"22".repeat(20)}`,
        amountBaseUnits: "125000000",
        blockNumber: 100n,
        blockHash: hashFor(100n),
        confirmations: 1,
        state: "SUBMITTED",
      },
    });

    const expired = await expireOverdueInvoices(new Date());
    expect(expired).toBe(0);

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("PENDING");
  });
});
