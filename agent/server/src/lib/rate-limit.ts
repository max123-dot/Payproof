import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Bounded fixed-window limiter (SECURITY.md §2.5).
 *
 * The map is capped and expired buckets are pruned so a hostile client cannot
 * grow memory without bound. Phase One runs a single API process; a multi-node
 * deployment must move these counters to a shared store (documented in
 * docs/architecture.md).
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly maxEntries = 10_000,
  ) {}

  check(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= Date.now()) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (bucket.count >= this.max) {
      return { allowed: false, retryAfterSeconds: retryAfter(bucket) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  consume(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      this.prune(now);
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (bucket.count >= this.max) {
      return { allowed: false, retryAfterSeconds: retryAfter(bucket) };
    }
    bucket.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  /** Drops every bucket. Used by the integration suite between tests. */
  clear(): void {
    this.buckets.clear();
  }

  private prune(now: number): void {
    if (this.buckets.size <= this.maxEntries) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
    while (this.buckets.size > this.maxEntries) {
      const oldest = this.buckets.keys().next();
      if (oldest.done) break;
      this.buckets.delete(oldest.value);
    }
  }
}

function retryAfter(bucket: Bucket): number {
  return Math.max(1, Math.ceil((bucket.resetAt - Date.now()) / 1000));
}

export const limiters = {
  loginIp: new RateLimiter(env.RATE_LIMIT_LOGIN_IP_MAX, env.RATE_LIMIT_WINDOW_MS),
  loginAccount: new RateLimiter(env.RATE_LIMIT_LOGIN_ACCOUNT_MAX, env.RATE_LIMIT_WINDOW_MS),
  registerIp: new RateLimiter(env.RATE_LIMIT_REGISTER_MAX, env.RATE_LIMIT_WINDOW_MS),
  passwordResetIp: new RateLimiter(env.RATE_LIMIT_PASSWORD_RESET_MAX, env.RATE_LIMIT_WINDOW_MS),
  passwordResetAccount: new RateLimiter(
    env.RATE_LIMIT_PASSWORD_RESET_MAX,
    env.RATE_LIMIT_WINDOW_MS,
  ),
  api: new RateLimiter(env.RATE_LIMIT_API_MAX, env.RATE_LIMIT_WINDOW_MS, 20_000),
  walletChallenge: new RateLimiter(env.RATE_LIMIT_WALLET_CHALLENGE_MAX, env.RATE_LIMIT_WINDOW_MS),
  walletVerify: new RateLimiter(env.RATE_LIMIT_WALLET_VERIFY_MAX, env.RATE_LIMIT_WINDOW_MS),
  invoiceCreate: new RateLimiter(env.RATE_LIMIT_INVOICE_CREATE_MAX, env.RATE_LIMIT_WINDOW_MS),
  publicVerify: new RateLimiter(env.RATE_LIMIT_PUBLIC_VERIFY_MAX, env.RATE_LIMIT_WINDOW_MS, 50_000),
  publicVerifyId: new RateLimiter(
    env.RATE_LIMIT_PUBLIC_VERIFY_ID_MAX,
    env.RATE_LIMIT_WINDOW_MS,
    50_000,
  ),
};

export function enforceRateLimit(limiter: RateLimiter, key: string): void {
  const result = limiter.consume(key);
  if (!result.allowed) {
    throw new AppError(429, "RATE_LIMITED", "Too many requests. Please try again later.", {
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
}

export function clientIp(req: Request): string {
  return req.ip ?? "unknown";
}

/**
 * Clears all counters. Only used by tests: production processes never reset
 * limiter state, and a multi-node deployment would back these with Redis.
 */
export function resetRateLimits(): void {
  for (const limiter of Object.values(limiters)) limiter.clear();
}

export function apiRateLimit(req: Request, _res: Response, next: NextFunction): void {
  enforceRateLimit(limiters.api, clientIp(req));
  next();
}

/**
 * Named-limiter middleware for Phase Two routes. The key function decides the
 * bucket (per IP for most routes, per public identifier for verification).
 */
export function rateLimit(
  limiter: RateLimiter,
  key: (req: Request) => string,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, _res, next) => {
    enforceRateLimit(limiter, key(req));
    next();
  };
}
