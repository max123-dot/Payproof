import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";

/**
 * Signed double-submit CSRF tokens (SECURITY.md §2.4).
 *
 * The token is `<nonce>.<HMAC-SHA256(nonce)>`. Signing prevents an attacker who
 * can plant a cookie from choosing their own token value, which is the known
 * weakness of naive double-submit. The cookie is HttpOnly; the SPA holds the
 * token in memory only.
 */
function sign(nonce: string): string {
  return createHmac("sha256", env.CSRF_SECRET).update(nonce).digest("base64url");
}

export function createCsrfToken(): string {
  const nonce = randomBytes(24).toString("base64url");
  return `${nonce}.${sign(nonce)}`;
}

export function isValidCsrfToken(token: string | undefined): boolean {
  if (!token) return false;
  const separator = token.indexOf(".");
  if (separator <= 0 || separator === token.length - 1) return false;
  const nonce = token.slice(0, separator);
  const providedSignature = Buffer.from(token.slice(separator + 1));
  const expectedSignature = Buffer.from(sign(nonce));
  return (
    providedSignature.length === expectedSignature.length &&
    timingSafeEqual(providedSignature, expectedSignature)
  );
}
