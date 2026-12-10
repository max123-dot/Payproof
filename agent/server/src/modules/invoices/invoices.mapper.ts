import type {
  ChainTransactionResponse,
  InvoiceDetailResponse,
  InvoiceEventResponse,
  InvoiceResponse,
} from "@payproof/shared";
import type { InvoiceEventActorType, InvoiceEventType, InvoiceStatus } from "@payproof/shared";

interface InvoiceRecord {
  id: string;
  publicId: string;
  status: InvoiceStatus;
  description: string;
  customerName: string | null;
  customerEmail: string | null;
  chainId: number;
  tokenAddress: string | null;
  tokenSymbol: string;
  tokenDecimals: number;
  amountBaseUnits: string;
  contentHash: string;
  hashVersion: number;
  createdAt: Date;
  expiresAt: Date;
  txHash: string | null;
  paidAt: Date | null;
  confirmations: number;
}

interface ChainTransactionRecord {
  id: string;
  chainId: number;
  txHash: string;
  logIndex: number;
  fromAddress: string;
  toAddress: string;
  amountBaseUnits: string;
  blockNumber: bigint;
  confirmations: number;
  state: ChainTransactionResponse["state"];
  observedAt: Date;
  confirmedAt: Date | null;
}

interface InvoiceEventRecord {
  id: string;
  type: InvoiceEventType;
  actorType: InvoiceEventActorType;
  actorUserId: string | null;
  createdAt: Date;
}

/**
 * Explicit mappers. Internal columns (businessId, merchantWalletId, createdBy,
 * hash inputs) are not part of the list shape; the single-invoice shape adds
 * only the append-only event trail.
 */
export function toInvoiceDto(invoice: InvoiceRecord, appOrigin: string): InvoiceResponse {
  return {
    id: invoice.id,
    publicId: invoice.publicId,
    status: invoice.status,
    description: invoice.description,
    customerName: invoice.customerName,
    customerEmail: invoice.customerEmail,
    chainId: invoice.chainId,
    tokenAddress: invoice.tokenAddress,
    tokenSymbol: invoice.tokenSymbol,
    tokenDecimals: invoice.tokenDecimals,
    amountBaseUnits: invoice.amountBaseUnits,
    contentHash: invoice.contentHash,
    hashVersion: invoice.hashVersion,
    createdAt: invoice.createdAt.toISOString(),
    expiresAt: invoice.expiresAt.toISOString(),
    txHash: invoice.txHash,
    paidAt: invoice.paidAt ? invoice.paidAt.toISOString() : null,
    confirmations: invoice.confirmations,
    verificationUrl: `${appOrigin}/verify/${invoice.publicId}`,
  };
}

export function toInvoiceEventDto(event: InvoiceEventRecord): InvoiceEventResponse {
  return {
    id: event.id,
    type: event.type,
    actorType: event.actorType,
    actorUserId: event.actorUserId,
    createdAt: event.createdAt.toISOString(),
  };
}

export function toChainTransactionDto(
  transaction: ChainTransactionRecord,
): ChainTransactionResponse {
  return {
    id: transaction.id,
    chainId: transaction.chainId,
    txHash: transaction.txHash,
    logIndex: transaction.logIndex,
    fromAddress: transaction.fromAddress,
    toAddress: transaction.toAddress,
    amountBaseUnits: transaction.amountBaseUnits,
    blockNumber: transaction.blockNumber.toString(),
    confirmations: transaction.confirmations,
    state: transaction.state,
    observedAt: transaction.observedAt.toISOString(),
    confirmedAt: transaction.confirmedAt ? transaction.confirmedAt.toISOString() : null,
  };
}

export function toInvoiceDetailDto(
  invoice: InvoiceRecord,
  events: InvoiceEventRecord[],
  transactions: ChainTransactionRecord[],
  appOrigin: string,
): InvoiceDetailResponse {
  return {
    ...toInvoiceDto(invoice, appOrigin),
    events: events.map(toInvoiceEventDto),
    transactions: transactions.map(toChainTransactionDto),
  };
}
