import { createHash, randomBytes } from "node:crypto";

/**
 * Opaque credentials (session tokens, reset tokens).
 *
 * 32 bytes of CSPRNG output is 256 bits of entropy, encoded as base64url so it
 * is cookie- and URL-safe. Only the SHA-256 digest is ever persisted: a
 * database leak does not yield usable sessions (SECURITY.md §2.3).
 */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
