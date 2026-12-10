-- CreateEnum
CREATE TYPE "ChainTransactionState" AS ENUM ('SUBMITTED', 'CONFIRMED', 'FAILED', 'REORGED');

-- CreateTable
CREATE TABLE "ChainTransaction" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "chainId" INTEGER NOT NULL,
    "txHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "amountBaseUnits" TEXT NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "blockHash" TEXT NOT NULL,
    "confirmations" INTEGER NOT NULL DEFAULT 0,
    "state" "ChainTransactionState" NOT NULL DEFAULT 'SUBMITTED',
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChainTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentWatcherCursor" (
    "id" UUID NOT NULL,
    "chainId" INTEGER NOT NULL,
    "lastProcessedBlock" BIGINT NOT NULL,
    "lastProcessedBlockHash" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentWatcherCursor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChainTransaction_invoiceId_state_idx" ON "ChainTransaction"("invoiceId", "state");

-- CreateIndex
CREATE INDEX "ChainTransaction_chainId_blockNumber_idx" ON "ChainTransaction"("chainId", "blockNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ChainTransaction_chainId_txHash_logIndex_key" ON "ChainTransaction"("chainId", "txHash", "logIndex");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentWatcherCursor_chainId_key" ON "PaymentWatcherCursor"("chainId");

-- AddForeignKey
ALTER TABLE "ChainTransaction" ADD CONSTRAINT "ChainTransaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
