import type { PublicInvoiceResponse } from "@payproof/shared";
import { prisma } from "../../database/prisma.js";
import { AppError } from "../../lib/errors.js";

/**
 * Public verification.
 *
 * The `select` below is the security boundary: customer fields, internal IDs,
 * membership data, and the merchant wallet address are not selected at all, so
 * they cannot leak through a later mapping mistake. The returned object is
 * typed against `PublicInvoiceResponse`.
 */
export async function getPublicInvoice(publicId: string): Promise<PublicInvoiceResponse> {
  const invoice = await prisma.invoice.findUnique({
    where: { publicId },
    select: {
      publicId: true,
      status: true,
      amountBaseUnits: true,
      tokenSymbol: true,
      tokenDecimals: true,
      chainId: true,
      contentHash: true,
      createdAt: true,
      expiresAt: true,
      paidAt: true,
      txHash: true,
      business: { select: { name: true } },
      // Only the address frozen on this invoice's wallet. The internal wallet
      // ID is not selected, so it cannot leak through the mapper.
      merchantWallet: { select: { addressChecksum: true, chainId: true } },
    },
  });

  if (!invoice) throw AppError.notFound("Invoice not found.");

  // Creation always derives both values from the same wallet row. A mismatch
  // means the stored record is corrupt, so refuse to publish a recipient the
  // payer could send funds to on the wrong chain.
  if (invoice.merchantWallet.chainId !== invoice.chainId) {
    throw new AppError(
      409,
      "INVOICE_RECIPIENT_UNAVAILABLE",
      "This invoice's receiving wallet is not available on the invoice network.",
    );
  }

  return {
    publicId: invoice.publicId,
    status: invoice.status,
    amountBaseUnits: invoice.amountBaseUnits,
    tokenSymbol: invoice.tokenSymbol,
    tokenDecimals: invoice.tokenDecimals,
    chainId: invoice.chainId,
    recipientAddress: invoice.merchantWallet.addressChecksum,
    contentHash: invoice.contentHash,
    issuer: { businessName: invoice.business.name },
    createdAt: invoice.createdAt.toISOString(),
    expiresAt: invoice.expiresAt.toISOString(),
    paidAt: invoice.paidAt ? invoice.paidAt.toISOString() : null,
    txHash: invoice.txHash,
  };
}
