-- Phase Two payment hardening.
--
-- 1. Durable evidence for transfers that no single invoice could safely claim.
-- 2. A denormalized recipient address on Invoice so PostgreSQL can enforce the
--    "one simultaneously payable invoice per recipient/chain/token/amount"
--    rule. A partial unique index cannot join to "Wallet", and relying on
--    merchantWalletId alone would let a revoked-and-relinked wallet produce two
--    payable invoices with the same on-chain recipient.

-- CreateEnum
CREATE TYPE "UnmatchedTransferReason" AS ENUM ('NO_MATCH', 'AMBIGUOUS');

-- CreateTable
CREATE TABLE "UnmatchedTransfer" (
    "id" UUID NOT NULL,
    "chainId" INTEGER NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "amountBaseUnits" TEXT NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "blockHash" TEXT NOT NULL,
    "reason" "UnmatchedTransferReason" NOT NULL,
    "candidateInvoiceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastObservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNote" TEXT,

    CONSTRAINT "UnmatchedTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UnmatchedTransfer_reason_resolvedAt_idx" ON "UnmatchedTransfer"("reason", "resolvedAt");

-- CreateIndex
CREATE INDEX "UnmatchedTransfer_toAddress_amountBaseUnits_idx" ON "UnmatchedTransfer"("toAddress", "amountBaseUnits");

-- CreateIndex
CREATE INDEX "UnmatchedTransfer_chainId_blockNumber_idx" ON "UnmatchedTransfer"("chainId", "blockNumber");

-- CreateIndex
CREATE UNIQUE INDEX "UnmatchedTransfer_chainId_txHash_logIndex_key" ON "UnmatchedTransfer"("chainId", "txHash", "logIndex");

-- AlterTable: add nullable, backfill from the wallet row, then enforce NOT NULL.
ALTER TABLE "Invoice" ADD COLUMN "merchantAddressLower" TEXT;

UPDATE "Invoice" AS i
SET "merchantAddressLower" = w."addressLower"
FROM "Wallet" AS w
WHERE w."id" = i."merchantWalletId";

ALTER TABLE "Invoice" ALTER COLUMN "merchantAddressLower" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Invoice_merchantAddressLower_idx" ON "Invoice"("merchantAddressLower");

-- Partial unique index: at most one PENDING invoice can be payable for the same
-- on-chain recipient, chain, token contract, and exact base-unit amount. The
-- token address is optional in the schema, so the index uses COALESCE; the
-- expression is immutable and therefore valid in an index predicate.
--
-- Prisma cannot express a partial/expression unique index, so this object is
-- intentionally invisible to schema.prisma. Do not let a future `migrate dev`
-- diff drop it: re-add it by hand if Prisma proposes a DROP INDEX.
--
-- Refuse to install the rule over data that already violates it. Silently
-- cancelling or merging existing invoices would be a business decision, and
-- leaving them payable is exactly the ambiguity this migration removes.
DO $$
DECLARE
  duplicate_groups INTEGER;
BEGIN
  SELECT COUNT(*) INTO duplicate_groups
  FROM (
    SELECT 1
    FROM "Invoice"
    WHERE "status" = 'PENDING'
    GROUP BY "chainId", "merchantAddressLower", COALESCE(LOWER("tokenAddress"), ''), "amountBaseUnits"
    HAVING COUNT(*) > 1
  ) AS duplicates;

  IF duplicate_groups > 0 THEN
    RAISE EXCEPTION
      'Cannot enforce one payable invoice per payment key: % duplicate group(s) exist.',
      duplicate_groups
      USING HINT = 'Cancel or change the amount of duplicate PENDING invoices, then re-run the migration.';
  END IF;
END
$$;

CREATE UNIQUE INDEX "Invoice_pending_payment_key"
  ON "Invoice" (
    "chainId",
    "merchantAddressLower",
    COALESCE(LOWER("tokenAddress"), ''),
    "amountBaseUnits"
  )
  WHERE "status" = 'PENDING';
