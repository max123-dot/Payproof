import { randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { logger } from "./logger.js";

/**
 * Argon2id at the OWASP baseline (SECURITY.md §2.1):
 * memory 19 MiB, 2 iterations, parallelism 1.
 *
 * Login latency is intentionally ~50-150 ms; TIME_SPACE_COMPLEXITY.md budgets
 * 400 ms p95, so there is headroom before tuning upward.
 */
export const PASSWORD_POLICY = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  // @node-rs/argon2 declares `Algorithm` as an ambient const enum, which
  // `verbatimModuleSyntax` forbids reading at runtime. 2 is Argon2id.
  algorithm: 2,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, PASSWORD_POLICY);
}

let dummyHashPromise: Promise<string> | undefined;

function dummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(32).toString("hex"));
  return dummyHashPromise;
}

export async function verifyPassword(encodedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(encodedHash, password);
  } catch (error) {
    // A malformed hash is a data-integrity problem, not a valid password.
    logger.warn({ err: error }, "Stored password hash could not be verified");
    return false;
  }
}

/**
 * Runs a full Argon2 verification when no user exists, so response timing does
 * not reveal whether an email is registered (SECURITY.md §2.2).
 */
export async function performDummyVerification(password: string): Promise<void> {
  const encoded = await dummyHash();
  try {
    await verify(encoded, password);
  } catch (error) {
    // The dummy hash is generated locally and cannot fail to parse; log rather
    // than silently swallowing an unexpected library error.
    logger.debug({ err: error }, "Dummy password verification failed unexpectedly");
  }
}

/** True when a stored hash predates the current policy and should be upgraded. */
export function needsRehash(encodedHash: string): boolean {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(encodedHash);
  if (!match) return true;
  const memoryCost = Number(match[1] ?? 0);
  const timeCost = Number(match[2] ?? 0);
  const parallelism = Number(match[3] ?? 0);
  return (
    memoryCost < PASSWORD_POLICY.memoryCost ||
    timeCost < PASSWORD_POLICY.timeCost ||
    parallelism < PASSWORD_POLICY.parallelism
  );
}
