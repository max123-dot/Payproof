import type { WalletResponse } from "@payproof/shared";

interface WalletRecord {
  id: string;
  addressChecksum: string;
  chainId: number;
  verifiedAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

/**
 * Explicit mapper: a Prisma `Wallet` row is never serialized directly. The
 * lowercase address used for uniqueness is not part of the wire shape.
 */
export function toWalletDto(wallet: WalletRecord): WalletResponse {
  return {
    id: wallet.id,
    addressChecksum: wallet.addressChecksum,
    chainId: wallet.chainId,
    status: wallet.revokedAt ? "REVOKED" : "ACTIVE",
    verifiedAt: wallet.verifiedAt.toISOString(),
    revokedAt: wallet.revokedAt ? wallet.revokedAt.toISOString() : null,
    createdAt: wallet.createdAt.toISOString(),
  };
}
