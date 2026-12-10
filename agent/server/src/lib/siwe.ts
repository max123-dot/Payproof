import { createHash, randomBytes } from "node:crypto";
import { getAddress, isAddress, type Address } from "viem";
import { env } from "../config/env.js";

/**
 * Minimal EIP-4361 (Sign-In with Ethereum) message builder and nonce helpers.
 *
 * The `siwe` package is deliberately not a dependency: Phase Two needs only the
 * canonical message format, the nonce rules, and `viem`'s signature recovery.
 *
 * Security notes:
 * - The message binds the domain, URI, chain, address, business, and expiry.
 *   The business URN stops a signature collected for one tenant being replayed
 *   against another.
 * - Only the SHA-256 digest of the nonce is persisted (`WalletChallenge.nonceHash`).
 *   The nonce itself exists only inside the message the client signs, which the
 *   client sends back for verification.
 */

export const SIWE_VERSION = "1";

/** Host part of APP_ORIGIN, which is what EIP-4361 expects in the first line. */
export function siweDomain(): string {
  return new URL(env.APP_ORIGIN).host;
}

export function siweUri(): string {
  return env.APP_ORIGIN;
}

export function businessResourceUrn(businessId: string): string {
  return `urn:payproof:business:${businessId}`;
}

/** 32 bytes of CSPRNG output, base64url encoded (A-Z, a-z, 0-9, -, _). */
export function createSiweNonce(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSiweNonce(nonce: string): string {
  return createHash("sha256").update(nonce).digest("hex");
}

export class InvalidAddressError extends Error {}

/**
 * Normalizes an EVM address to its EIP-55 checksum form.
 *
 * `strict: true` rejects a mixed-case address whose checksum is wrong, which
 * is the property a regex cannot provide. All-lowercase and all-uppercase
 * inputs are accepted and normalized.
 */
export function normalizeEvmAddress(input: string): {
  address: Address;
  addressLower: string;
} {
  const trimmed = input.trim();
  if (!isAddress(trimmed, { strict: true })) {
    throw new InvalidAddressError("Enter a valid EVM address.");
  }
  try {
    const address = getAddress(trimmed);
    return { address, addressLower: address.toLowerCase() };
  } catch {
    throw new InvalidAddressError("Enter a valid EVM address.");
  }
}

export interface SiweFields {
  address: string;
  chainId: number;
  nonce: string;
  businessId: string;
  issuedAt: Date;
  expiresAt: Date;
}

/**
 * Builds the exact message the user signs. `buildSiweMessage` is also used to
 * re-derive the expected message during verification, so a tampered field can
 * never be accepted: the reconstruction is compared byte-for-byte.
 */
export function buildSiweMessage(fields: SiweFields): string {
  return [
    `${siweDomain()} wants you to sign in with your Ethereum account:`,
    fields.address,
    "",
    `Link this wallet to PayProof business ${fields.businessId}.`,
    "",
    `URI: ${siweUri()}`,
    `Version: ${SIWE_VERSION}`,
    `Chain ID: ${fields.chainId}`,
    `Nonce: ${fields.nonce}`,
    `Issued At: ${fields.issuedAt.toISOString()}`,
    `Expiration Time: ${fields.expiresAt.toISOString()}`,
    "",
    "Resources:",
    `- ${businessResourceUrn(fields.businessId)}`,
  ].join("\n");
}

const NONCE_LINE = /^Nonce: ([A-Za-z0-9_-]{16,128})$/m;

/** Extracts the nonce so its digest can be compared with the stored hash. */
export function extractSiweNonce(message: string): string | null {
  const match = NONCE_LINE.exec(message);
  return match?.[1] ?? null;
}
