import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { readCookie } from "../lib/cookies.js";
import { isValidCsrfToken } from "../lib/csrf.js";
import { AppError } from "../lib/errors.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function isAllowedOrigin(value: string): boolean {
  try {
    return new URL(value).origin === env.APP_ORIGIN;
  } catch {
    return false;
  }
}

function tokensMatch(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * CSRF defence for every state-changing request (SECURITY.md §2.4):
 * 1. Origin (or Referer) must equal the configured application origin.
 * 2. `X-CSRF-Token` must match the signed, HttpOnly double-submit cookie.
 *
 * Applied globally to `/api/v1`, so a new mutating route is protected by
 * default rather than by remembering to opt in.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const source = req.get("origin") ?? req.get("referer");
  if (!source || !isAllowedOrigin(source)) {
    throw new AppError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed.");
  }

  const cookieToken = readCookie(req, env.CSRF_COOKIE_NAME);
  const headerToken = req.get("x-csrf-token");

  if (
    !cookieToken ||
    !headerToken ||
    !tokensMatch(cookieToken, headerToken) ||
    !isValidCsrfToken(cookieToken)
  ) {
    throw new AppError(
      403,
      "CSRF_INVALID",
      "Security check failed. Reload the page and try again.",
    );
  }

  next();
}
