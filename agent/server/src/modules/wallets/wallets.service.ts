import type {
  CreateWalletChallengeInput,
  VerifyWalletChallengeInput,
  WalletChallengeResponse,
  WalletResponse,
} from "@payproof/shared";
import { BUSINESS_EDIT_ROLES } from "@payproof/shared";
import { recoverMessageAddress, type Hex } from "viem";
import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { AppError, isPrismaUniqueViolation } from "../../lib/errors.js";
import {
  InvalidAddressError,
  buildSiweMessage,
  createSiweNonce,
  extractSiweNonce,
  hashSiweNonce,
  normalizeEvmAddress,
} from "../../lib/siwe.js";
import {
  requireBusinessMembership,
  requireBusinessRole,
} from "../businesses/businesses.authorization.js";
import { toWalletDto } from "./wallets.mapper.js";

/** QDay Aevum testnet is 44005; the list is configurable, not hardcoded. */
export function allowedChainIds(): number[] {
  return env.WALLET_ALLOWED_CHAIN_IDS.split(",").map((value) => Number(value));
}

function challengeUsed(): AppError {
  return new AppError(409, "WALLET_CHALLENGE_USED", "This wallet challenge has already been used.");
}

function challengeExpired(): AppError {
  return new AppError(422, "WALLET_CHALLENGE_EXPIRED", "This wallet challenge has expired.", {
    details: [{ field: "challengeId", message: "This wallet challenge has expired." }],
  });
}

function alreadyLinked(): AppError {
  return new AppError(
    409,
    "WALLET_ALREADY_LINKED",
    "This wallet address is already linked to a business.",
  );
}

function invalidProof(field: "message" | "signature", message: string): AppError {
  return AppError.validation(message, [{ field, message }]);
}

/**
 * Step 1 of the SIWE flow: issue a challenge bound to the caller, the business,
 * the chain, and the declared address. Only the nonce digest is stored.
 */
export async function createWalletChallenge(
  userId: string,
  businessId: string,
  input: CreateWalletChallengeInput,
): Promise<WalletChallengeResponse> {
  const membership = await requireBusinessMembership(userId, businessId);
  requireBusinessRole(membership, BUSINESS_EDIT_ROLES);

  if (!allowedChainIds().includes(input.chainId)) {
    throw AppError.validation("Unsupported chain.", [
      { field: "chainId", message: "This chain is not supported." },
    ]);
  }

  let normalized: { address: string; addressLower: string };
  try {
    normalized = normalizeEvmAddress(input.address);
  } catch (error) {
    if (error instanceof InvalidAddressError) {
      throw AppError.validation("Enter a valid EVM address.", [
        { field: "address", message: error.message },
      ]);
    }
    throw error;
  }

  // DECIDE-2: one active link per (chainId, addressLower) across all tenants.
  const existing = await prisma.wallet.findFirst({
    where: {
      chainId: input.chainId,
      addressLower: normalized.addressLower,
      revokedAt: null,
    },
    select: { id: true },
  });
  if (existing) throw alreadyLinked();

  const nonce = createSiweNonce();
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + env.WALLET_CHALLENGE_TTL_SECONDS * 1_000);

  const message = buildSiweMessage({
    address: normalized.address,
    chainId: input.chainId,
    nonce,
    businessId,
    issuedAt,
    expiresAt,
  });

  const challenge = await prisma.walletChallenge.create({
    data: {
      businessId,
      userId,
      addressLower: normalized.addressLower,
      addressChecksum: normalized.address,
      chainId: input.chainId,
      nonceHash: hashSiweNonce(nonce),
      issuedAt,
      expiresAt,
    },
    select: { id: true },
  });

  return {
    challengeId: challenge.id,
    message,
    expiresAt: expiresAt.toISOString(),
  };
}

/**
 * Step 2: verify the signature against the challenge record.
 *
 * The signed message is rebuilt from the stored challenge fields and compared
 * byte-for-byte, so domain, URI, chain, address, business, or expiry tampering
 * fails before a signature is even recovered. The signer must equal the address
 * stored on the challenge — a client-supplied address is never consulted.
 */
export async function verifyWalletChallenge(
  userId: string,
  businessId: string,
  input: VerifyWalletChallengeInput,
): Promise<WalletResponse> {
  const membership = await requireBusinessMembership(userId, businessId);
  requireBusinessRole(membership, BUSINESS_EDIT_ROLES);

  const challenge = await prisma.walletChallenge.findFirst({
    where: { id: input.challengeId, businessId, userId },
    select: {
      id: true,
      businessId: true,
      addressLower: true,
      addressChecksum: true,
      chainId: true,
      nonceHash: true,
      issuedAt: true,
      expiresAt: true,
      usedAt: true,
    },
  });
  if (!challenge) throw AppError.notFound("Wallet challenge not found.");
  if (challenge.usedAt) throw challengeUsed();

  const now = new Date();
  if (challenge.expiresAt.getTime() <= now.getTime()) throw challengeExpired();

  const nonce = extractSiweNonce(input.message);
  if (!nonce || hashSiweNonce(nonce) !== challenge.nonceHash) {
    throw invalidProof("message", "The signed message does not match the issued challenge.");
  }

  const expected = buildSiweMessage({
    address: challenge.addressChecksum,
    chainId: challenge.chainId,
    nonce,
    businessId: challenge.businessId,
    issuedAt: challenge.issuedAt,
    expiresAt: challenge.expiresAt,
  });
  if (input.message.trim() !== expected) {
    throw invalidProof("message", "The signed message does not match the issued challenge.");
  }

  let recovered: string | null;
  try {
    recovered = await recoverMessageAddress({
      message: input.message,
      signature: input.signature as Hex,
    });
  } catch {
    recovered = null;
  }

  if (!recovered || recovered.toLowerCase() !== challenge.addressLower) {
    throw invalidProof("signature", "The signature was not produced by the challenge address.");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      // Consume the nonce atomically: exactly one row may transition.
      const consumed = await tx.walletChallenge.updateMany({
        where: { id: challenge.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw challengeUsed();

      // Re-check inside the transaction so a concurrent verify cannot create a
      // second active link for the same address.
      const activeLink = await tx.wallet.findFirst({
        where: {
          chainId: challenge.chainId,
          addressLower: challenge.addressLower,
          revokedAt: null,
        },
        select: { id: true },
      });
      if (activeLink) throw alreadyLinked();

      const wallet = await tx.wallet.create({
        data: {
          businessId: challenge.businessId,
          addressLower: challenge.addressLower,
          addressChecksum: challenge.addressChecksum,
          chainId: challenge.chainId,
          verifiedAt: now,
          createdByUserId: userId,
        },
        select: {
          id: true,
          addressChecksum: true,
          chainId: true,
          verifiedAt: true,
          revokedAt: true,
          createdAt: true,
        },
      });

      await tx.walletChallenge.update({
        where: { id: challenge.id },
        data: { walletId: wallet.id },
      });

      return toWalletDto(wallet);
    });
  } catch (error) {
    // The partial unique index is the final arbiter under concurrency.
    if (isPrismaUniqueViolation(error)) throw alreadyLinked();
    throw error;
  }
}

export async function listWallets(
  userId: string,
  businessId: string,
  page: number,
  limit: number,
): Promise<{ wallets: WalletResponse[]; total: number }> {
  await requireBusinessMembership(userId, businessId);

  const where = { businessId };
  const [rows, total] = await Promise.all([
    prisma.wallet.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        addressChecksum: true,
        chainId: true,
        verifiedAt: true,
        revokedAt: true,
        createdAt: true,
      },
    }),
    prisma.wallet.count({ where }),
  ]);

  return { wallets: rows.map(toWalletDto), total };
}

/**
 * Soft revocation. Idempotent by design: revoking an already-revoked wallet
 * returns the existing timestamp rather than an error, so a retried request
 * cannot become a confusing 409.
 */
export async function revokeWallet(
  userId: string,
  businessId: string,
  walletId: string,
): Promise<WalletResponse> {
  const membership = await requireBusinessMembership(userId, businessId);
  requireBusinessRole(membership, BUSINESS_EDIT_ROLES);

  // The business ID is part of the lookup: a wallet from another tenant is a 404.
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, businessId },
    select: { id: true, revokedAt: true },
  });
  if (!wallet) throw AppError.notFound("Wallet not found.");

  if (wallet.revokedAt) {
    const current = await prisma.wallet.findUniqueOrThrow({
      where: { id: wallet.id },
      select: {
        id: true,
        addressChecksum: true,
        chainId: true,
        verifiedAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
    return toWalletDto(current);
  }

  const revoked = await prisma.wallet.update({
    where: { id: wallet.id },
    data: { revokedAt: new Date() },
    select: {
      id: true,
      addressChecksum: true,
      chainId: true,
      verifiedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });

  return toWalletDto(revoked);
}

/**
 * Retention job: challenges are useless after expiry + retention and their
 * nonce digests should not accumulate forever. Used challenges are removed
 * once the retention window has passed.
 */
export async function purgeExpiredWalletChallenges(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - env.WALLET_CHALLENGE_RETENTION_HOURS * 60 * 60 * 1_000);
  const result = await prisma.walletChallenge.deleteMany({
    where: { expiresAt: { lt: cutoff } },
  });
  return result.count;
}
