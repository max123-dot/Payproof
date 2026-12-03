import type { CookieOptions, Request, Response } from "express";
import { env } from "../config/env.js";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Cookie flags are fixed here so no route can weaken them by accident
 * (SECURITY.md §2.3): HttpOnly, Secure (per environment), SameSite=Lax, Path=/.
 *
 * The CSRF cookie is HttpOnly as well. The SPA receives the token in the
 * `/auth/csrf` response body and echoes it in `X-CSRF-Token`; JavaScript never
 * needs to read the cookie, so keeping it HttpOnly is strictly safer.
 */
const baseOptions: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: "lax",
  path: "/",
};

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(env.SESSION_COOKIE_NAME, token, { ...baseOptions, maxAge: SEVEN_DAYS_MS });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(env.SESSION_COOKIE_NAME, baseOptions);
}

export function setCsrfCookie(res: Response, token: string): void {
  res.cookie(env.CSRF_COOKIE_NAME, token, { ...baseOptions, maxAge: SEVEN_DAYS_MS });
}

export function clearCsrfCookie(res: Response): void {
  res.clearCookie(env.CSRF_COOKIE_NAME, baseOptions);
}

export function readCookie(req: Request, name: string): string | undefined {
  const value: unknown = req.cookies?.[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
