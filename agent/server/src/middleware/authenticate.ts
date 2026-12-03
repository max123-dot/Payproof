import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { prisma } from "../database/prisma.js";
import { readCookie } from "../lib/cookies.js";
import { AppError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { hashToken } from "../lib/tokens.js";
import type { AuthenticatedUser } from "../types/auth.js";

export const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
/** Throttle the `lastUsedAt` write: at most once per minute per session. */
const LAST_USED_WRITE_INTERVAL_MS = 60_000;

export const authenticatedUserSelect = {
  id: true,
  email: true,
  fullName: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Resolves the opaque session cookie into a server-side session record.
 *
 * Both absolute (7 day) and idle (24 hour) lifetimes are enforced here. An
 * invalid or expired session is deleted and treated as unauthenticated; the
 * route layer decides whether that is a 401 or an anonymous response.
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = readCookie(req, env.SESSION_COOKIE_NAME);
  if (!token) throw AppError.unauthenticated();

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      lastUsedAt: true,
      expiresAt: true,
      user: { select: authenticatedUserSelect },
    },
  });

  const now = new Date();
  const expired =
    !session ||
    session.expiresAt.getTime() <= now.getTime() ||
    now.getTime() - session.lastUsedAt.getTime() > SESSION_IDLE_MS;

  if (!session || expired) {
    if (session) {
      try {
        await prisma.session.deleteMany({ where: { id: session.id } });
      } catch (error) {
        logger.warn({ err: error, sessionId: session.id }, "Failed to delete expired session");
      }
    }
    throw AppError.unauthenticated("Your session has expired. Please sign in again.");
  }

  if (now.getTime() - session.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastUsedAt: now },
    });
  }

  req.auth = { user: session.user, session: { id: session.id } };
  next();
}

export interface AuthContext {
  user: AuthenticatedUser;
  session: { id: string };
}

/** Fails closed: a handler that needs identity cannot run without it. */
export function requireAuth(req: Request): AuthContext {
  if (!req.auth) throw AppError.unauthenticated();
  return req.auth;
}
