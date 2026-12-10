import { randomBytes } from "node:crypto";
import type {
  CreateInvoiceInput,
  InvoiceDetailResponse,
  InvoiceListQuery,
  InvoiceResponse,
} from "@payproof/shared";
import { BUSINESS_EDIT_ROLES } from "@payproof/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { AppError, isPrismaUniqueViolation } from "../../lib/errors.js";
import {
  requireBusinessMembership,
  requireBusinessRole,
} from "../businesses/businesses.authorization.js";
import { computeInvoiceContentHash } from "./invoices.hash.js";
import { toInvoiceDetailDto, toInvoiceDto } from "./invoices.mapper.js";

const DAY_MS = 24 * 60 * 60 * 1_000;

/**
 * Base-10 integer, 1-78 digits, no sign, decimal point, exponent, or leading
 * zero. Mirrors the shared schema; the service re-checks so no future caller
 * can bypass validation.
 */
const AMOUNT_PATTERN = /^[1-9][0-9]{0,77}$/;

/** Fields frozen at issue. Only `status` (via the lifecycle) may change. */
export const IMMUTABLE_INVOICE_FIELDS = [
  "businessId",
  "merchantWalletId",
  "description",
  "customerName",
  "customerEmail",
  "chainId",
  "tokenAddress",
  "tokenSymbol",
  "tokenDecimals",
  "amountBaseUnits",
  "expiresAt",
  "contentHash",
] as const;

/**
 * Guards the immutability rule at the service boundary. There is intentionally
 * no update route, but a future endpoint must call this before writing content.
 */
export function assertInvoiceContentUnchanged(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
): void {
  for (const field of IMMUTABLE_INVOICE_FIELDS) {
    if (field in patch && patch[field] !== current[field]) {
      throw new AppError(409, "INVOICE_IMMUTABLE", "Invoice content is immutable after issue.");
    }
  }
}

const invoiceSelect = {
  id: true,
  publicId: true,
  status: true,
  description: true,
  customerName: true,
  customerEmail: true,
  chainId: true,
  tokenAddress: true,
  tokenSymbol: true,
  tokenDecimals: true,
  amountBaseUnits: true,
  contentHash: true,
  hashVersion: true,
  createdAt: true,
  expiresAt: true,
  txHash: true,
  paidAt: true,
  confirmations: true,
} as const;

const invoiceEventSelect = {
  id: true,
  type: true,
  actorType: true,
  actorUserId: true,
  createdAt: true,
} as const;

const chainTransactionSelect = {
  id: true,
  chainId: true,
  txHash: true,
  logIndex: true,
  fromAddress: true,
  toAddress: true,
  amountBaseUnits: true,
  blockNumber: true,
  confirmations: true,
  state: true,
  observedAt: true,
  confirmedAt: true,
} as const;

function invalidAmount(message = "Amount must be a positive integer in base units."): AppError {
  return AppError.validation(message, [{ field: "amountBaseUnits", message }]);
}

/**
 * True when a concurrently payable invoice already exists for the same
 * on-chain recipient, chain, token contract, and exact base-unit amount. Such
 * an invoice is indistinguishable from a new one in an ERC-20 `Transfer` log,
 * so the watcher could never know which invoice the payer meant.
 */
async function activeDuplicateExists(
  merchantAddressLower: string,
  chainId: number,
  tokenAddress: string | null,
  amountBaseUnits: string,
): Promise<boolean> {
  const existing = await prisma.invoice.findFirst({
    where: {
      merchantAddressLower,
      chainId,
      amountBaseUnits,
      status: "PENDING",
      ...(tokenAddress
        ? { tokenAddress: { equals: tokenAddress, mode: "insensitive" } }
        : { tokenAddress: null }),
    },
    select: { id: true },
  });
  return existing !== null;
}

function duplicatePayableInvoice(): AppError {
  return new AppError(
    409,
    "INVOICE_DUPLICATE_PAYMENT",
    "An open invoice with the same recipient, network, token, and amount already exists. Pay the existing invoice or use a different amount.",
    {
      details: [
        { field: "amountBaseUnits", message: "This amount is already payable on an open invoice." },
      ],
    },
  );
}

/**
 * Creates an invoice that is immediately `PENDING`.
 *
 * Phase Two has no DRAFT -> PENDING endpoint, so DRAFT is unreachable rather
 * than half-implemented: every invoice leaves creation issued and frozen.
 */
export async function createInvoice(
  userId: string,
  businessId: string,
  input: CreateInvoiceInput,
): Promise<InvoiceResponse> {
  const membership = await requireBusinessMembership(userId, businessId);
  requireBusinessRole(membership, BUSINESS_EDIT_ROLES);

  if (!AMOUNT_PATTERN.test(input.amountBaseUnits)) throw invalidAmount();
  if (BigInt(input.amountBaseUnits) <= 0n) throw invalidAmount();

  // The wallet must belong to this business; a foreign ID is a 404, not a 403.
  const wallet = await prisma.wallet.findFirst({
    where: { id: input.merchantWalletId, businessId },
    select: { id: true, chainId: true, revokedAt: true, addressLower: true },
  });
  if (!wallet) throw AppError.notFound("Wallet not found.");
  if (wallet.revokedAt) {
    throw AppError.validation("This wallet has been revoked.", [
      { field: "merchantWalletId", message: "This wallet has been revoked." },
    ]);
  }

  const now = new Date();
  const expiresInDays = input.expiresInDays ?? env.INVOICE_DEFAULT_EXPIRY_DAYS;
  const expiresAt = new Date(now.getTime() + expiresInDays * DAY_MS);
  if (expiresAt.getTime() <= now.getTime()) {
    throw AppError.validation("Expiry must be in the future.", [
      { field: "expiresInDays", message: "Expiry must be in the future." },
    ]);
  }

  // Token configuration is server-side only; the request cannot choose a token.
  const tokenAddress = env.QDAY_TOKEN_ADDRESS ?? null;
  const tokenSymbol = env.QDAY_TOKEN_SYMBOL;
  const tokenDecimals = env.QDAY_TOKEN_DECIMALS;
  const chainId = wallet.chainId;
  const customerName = input.customerName ?? null;
  const customerEmail = input.customerEmail ?? null;

  // Fast, friendly rejection. The partial unique index
  // ("Invoice_pending_payment_key") is the authoritative guard: this check
  // cannot stop two concurrent requests, the constraint can.
  if (
    await activeDuplicateExists(wallet.addressLower, chainId, tokenAddress, input.amountBaseUnits)
  ) {
    throw duplicatePayableInvoice();
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    // 32 random bytes = 256 bits, comfortably above the 128-bit requirement.
    const publicId = randomBytes(32).toString("base64url");
    const contentHash = computeInvoiceContentHash({
      businessId,
      publicId,
      merchantWalletId: wallet.id,
      description: input.description,
      customerName,
      customerEmail,
      chainId,
      tokenAddress,
      tokenSymbol,
      tokenDecimals,
      amountBaseUnits: input.amountBaseUnits,
      expiresAt,
    });

    try {
      const invoice = await prisma.$transaction(async (tx) => {
        const created = await tx.invoice.create({
          data: {
            publicId,
            businessId,
            merchantWalletId: wallet.id,
            merchantAddressLower: wallet.addressLower,
            createdByUserId: userId,
            customerName,
            customerEmail,
            description: input.description,
            chainId,
            tokenAddress,
            tokenSymbol,
            tokenDecimals,
            amountBaseUnits: input.amountBaseUnits,
            status: "PENDING",
            expiresAt,
            contentHash,
            hashVersion: 1,
          },
          select: invoiceSelect,
        });

        await tx.invoiceEvent.create({
          data: {
            invoiceId: created.id,
            type: "CREATED",
            actorType: "USER",
            actorUserId: userId,
            metadata: { status: "PENDING" },
          },
        });

        return created;
      });

      return toInvoiceDto(invoice, env.APP_ORIGIN);
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error;

      // Two unique indexes can raise P2002 here: `publicId` (retry with a new
      // random identifier) and the partial payment key (a real conflict). Ask
      // the database which one it was instead of trusting error metadata.
      const conflict = await activeDuplicateExists(
        wallet.addressLower,
        chainId,
        tokenAddress,
        input.amountBaseUnits,
      );
      if (conflict) throw duplicatePayableInvoice();
      if (attempt < 2) continue;
      throw error;
    }
  }

  throw new AppError(500, "INTERNAL_ERROR", "Could not allocate a unique invoice identifier.");
}

export async function listInvoices(
  userId: string,
  businessId: string,
  query: InvoiceListQuery,
): Promise<{ invoices: InvoiceResponse[]; total: number }> {
  await requireBusinessMembership(userId, businessId);

  const where = {
    businessId,
    ...(query.status ? { status: query.status } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: invoiceSelect,
    }),
    prisma.invoice.count({ where }),
  ]);

  return { invoices: rows.map((row) => toInvoiceDto(row, env.APP_ORIGIN)), total };
}

export async function getInvoice(
  userId: string,
  businessId: string,
  invoiceId: string,
): Promise<InvoiceDetailResponse> {
  await requireBusinessMembership(userId, businessId);

  // businessId is part of the query: a cross-tenant ID is indistinguishable
  // from a missing one, so the response is a plain 404.
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: {
      ...invoiceSelect,
      events: { select: invoiceEventSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      transactions: {
        select: chainTransactionSelect,
        orderBy: [{ blockNumber: "asc" }, { logIndex: "asc" }],
      },
    },
  });
  if (!invoice) throw AppError.notFound("Invoice not found.");

  const { events, transactions, ...record } = invoice;
  return toInvoiceDetailDto(record, events, transactions, env.APP_ORIGIN);
}

/** Cancellation is the only lifecycle transition exposed in this run. */
export async function cancelInvoice(
  userId: string,
  businessId: string,
  invoiceId: string,
): Promise<InvoiceResponse> {
  const membership = await requireBusinessMembership(userId, businessId);
  requireBusinessRole(membership, BUSINESS_EDIT_ROLES);

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: { id: true, status: true },
  });
  if (!invoice) throw AppError.notFound("Invoice not found.");
  if (invoice.status !== "PENDING") {
    throw new AppError(409, "INVOICE_INVALID_STATE", "Only pending invoices can be cancelled.");
  }

  // No immutable field is touched; the guard documents and enforces that.
  assertInvoiceContentUnchanged({ status: invoice.status }, { status: "CANCELLED" });

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.invoice.updateMany({
      where: { id: invoice.id, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    if (result.count !== 1) {
      throw new AppError(409, "INVOICE_INVALID_STATE", "Only pending invoices can be cancelled.");
    }

    await tx.invoiceEvent.create({
      data: {
        invoiceId: invoice.id,
        type: "CANCELLED",
        actorType: "USER",
        actorUserId: userId,
        metadata: { previousStatus: "PENDING" },
      },
    });

    return tx.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      select: invoiceSelect,
    });
  });

  return toInvoiceDto(updated, env.APP_ORIGIN);
}
