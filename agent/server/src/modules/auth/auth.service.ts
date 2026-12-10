import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  SessionDto,
  UserDto,
} from "@payproof/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { AppError, isPrismaUniqueViolation } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { mailer } from "../../lib/mailer.js";
import {
  hashPassword,
  needsRehash,
  performDummyVerification,
  verifyPassword,
} from "../../lib/password.js";
import { limiters } from "../../lib/rate-limit.js";
import { generateOpaqueToken, hashToken } from "../../lib/tokens.js";
import { SESSION_ABSOLUTE_MS, authenticatedUserSelect } from "../../middleware/authenticate.js";
import { toSessionDto, toUserDto } from "../../utils/mappers.js";
import { recordActivity } from "../activity/activity.service.js";

/**
 * Deliberately identical for new and existing emails (SECURITY.md §2.2), so the
 * wording must not promise that this attempt created or changed the account.
 */
export const REGISTRATION_MESSAGE =
  "Registration received. If this email is new, sign in with the password you chose. If you already had an account, use your existing password or reset it.";
export const PASSWORD_RESET_REQUEST_MESSAGE =
  "If an account exists for that email, a reset link has been sent.";

const MAX_SESSIONS_PER_USER = 10;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

function sessionMeta(meta: RequestMeta): { ip: string | null; userAgent: string | null } {
  return {
    ip: meta.ip ? meta.ip.slice(0, 64) : null,
    userAgent: meta.userAgent ? meta.userAgent.slice(0, 255) : null,
  };
}

/**
 * Creates a server-side session and returns the opaque token for the cookie.
 * When `previousToken` is supplied (login), the previous session record is
 * destroyed in the same transaction — rotation, not overwrite
 * (SECURITY.md §2.3).
 */
async function createSession(
  userId: string,
  meta: RequestMeta,
  previousToken?: string,
): Promise<string> {
  const token = generateOpaqueToken();
  const tokenHash = hashToken(token);
  const now = new Date();
  const { ip, userAgent } = sessionMeta(meta);

  await prisma.$transaction(async (tx) => {
    if (previousToken) {
      await tx.session.deleteMany({ where: { tokenHash: hashToken(previousToken) } });
    }

    await tx.session.create({
      data: {
        tokenHash,
        userId,
        ip,
        userAgent,
        createdAt: now,
        lastUsedAt: now,
        expiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS),
      },
    });

    // Bound session growth per account. `take` keeps the cleanup query bounded
    // even if a client has accumulated a large number of sessions.
    const excess = await tx.session.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: MAX_SESSIONS_PER_USER,
      take: 100,
      select: { id: true },
    });
    if (excess.length > 0) {
      await tx.session.deleteMany({ where: { id: { in: excess.map((row) => row.id) } } });
    }
  });

  return token;
}

export async function registerUser(
  input: RegisterInput,
  meta: RequestMeta,
): Promise<{ message: string }> {
  // Hash before the existence check so duplicate and new registrations take a
  // similar amount of time (SECURITY.md §2.2).
  const passwordHash = await hashPassword(input.password);

  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, fullName: true },
  });

  if (existing) {
    try {
      await mailer.sendAccountExistsNotice({ to: input.email, fullName: existing.fullName });
    } catch (error) {
      logger.error({ err: error, userId: existing.id }, "Failed to send account-exists notice");
    }
    logger.info(
      { event: "registration_duplicate", correlationHint: "email already registered" },
      "Registration attempt for an existing account",
    );
    return { message: REGISTRATION_MESSAGE };
  }

  try {
    const user = await prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        passwordChangedAt: new Date(),
      },
      select: { id: true },
    });

    await recordActivity({
      userId: user.id,
      type: "USER_REGISTERED",
      summary: "Account created",
      ip: meta.ip,
    });
  } catch (error) {
    if (!isPrismaUniqueViolation(error)) throw error;
    // Lost a race against a concurrent registration for the same email. The
    // response must stay identical to the success path.
    logger.info({ event: "registration_race" }, "Concurrent registration for the same email");
  }

  return { message: REGISTRATION_MESSAGE };
}

export async function loginUser(
  input: LoginInput,
  meta: RequestMeta,
  previousSessionToken?: string,
): Promise<{ user: UserDto; sessionToken: string }> {
  const accountKey = hashToken(input.email);

  // Failure-based account lockout. Checking before verification means a locked
  // account cannot be used as a password oracle.
  const accountLimit = limiters.loginAccount.check(accountKey);
  if (!accountLimit.allowed) {
    throw new AppError(429, "RATE_LIMITED", "Too many sign-in attempts. Try again later.", {
      retryAfterSeconds: accountLimit.retryAfterSeconds,
    });
  }

  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { ...authenticatedUserSelect, passwordHash: true },
  });

  if (!user) {
    await performDummyVerification(input.password);
    limiters.loginAccount.consume(accountKey);
    throw AppError.invalidCredentials();
  }

  const passwordValid = await verifyPassword(user.passwordHash, input.password);
  if (!passwordValid) {
    limiters.loginAccount.consume(accountKey);
    await recordActivity({
      userId: user.id,
      type: "USER_LOGIN_FAILED",
      summary: "Failed sign-in attempt",
      ip: meta.ip,
    });
    throw AppError.invalidCredentials();
  }

  limiters.loginAccount.reset(accountKey);

  if (needsRehash(user.passwordHash)) {
    try {
      const upgraded = await hashPassword(input.password);
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: upgraded } });
    } catch (error) {
      // A failed opportunistic upgrade must not block a valid sign-in.
      logger.warn({ err: error, userId: user.id }, "Password rehash on login failed");
    }
  }

  const sessionToken = await createSession(user.id, meta, previousSessionToken);

  await recordActivity({
    userId: user.id,
    type: "USER_LOGGED_IN",
    summary: "Signed in",
    ip: meta.ip,
  });

  return { user: toUserDto(user), sessionToken };
}

export async function logoutUser(
  sessionToken: string | undefined,
  meta: RequestMeta,
): Promise<void> {
  if (!sessionToken) return;
  const tokenHash = hashToken(sessionToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true },
  });
  if (!session) return;

  await prisma.session.deleteMany({ where: { id: session.id } });
  await recordActivity({
    userId: session.userId,
    type: "USER_LOGGED_OUT",
    summary: "Signed out",
    ip: meta.ip,
  });
}

export async function listSessions(
  userId: string,
  currentSessionId: string,
  page: number,
  limit: number,
): Promise<{ sessions: SessionDto[]; total: number }> {
  const now = new Date();
  const where = { userId, expiresAt: { gt: now } };
  const [rows, total] = await Promise.all([
    prisma.session.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        ip: true,
        userAgent: true,
      },
    }),
    prisma.session.count({ where }),
  ]);

  return {
    sessions: rows.map((row) => toSessionDto(row, currentSessionId)),
    total,
  };
}

export async function revokeSession(
  userId: string,
  sessionId: string,
  currentSessionId: string,
  meta: RequestMeta,
): Promise<{ currentRevoked: boolean }> {
  const session = await prisma.session.findFirst({
    where: { id: sessionId, userId },
    select: { id: true },
  });
  if (!session) throw AppError.notFound("Session not found.");

  await prisma.session.deleteMany({ where: { id: session.id } });
  await recordActivity({
    userId,
    type: "SESSION_REVOKED",
    summary: "Session revoked",
    ip: meta.ip,
  });

  return { currentRevoked: session.id === currentSessionId };
}

export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  meta: RequestMeta,
): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw AppError.unauthenticated();

  const currentValid = await verifyPassword(user.passwordHash, input.currentPassword);
  if (!currentValid) {
    throw new AppError(400, "INVALID_PASSWORD", "Current password is incorrect.");
  }

  const reused = await verifyPassword(user.passwordHash, input.newPassword);
  if (reused) {
    throw AppError.validation("Some fields need attention.", [
      { field: "newPassword", message: "Choose a password different from your current one." },
    ]);
  }

  const passwordHash = await hashPassword(input.newPassword);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, passwordChangedAt: new Date() },
    });
    // Password change is a privilege change: every existing session dies,
    // including the caller's, and a fresh session is issued below.
    await tx.session.deleteMany({ where: { userId } });
  });

  const sessionToken = await createSession(userId, meta);

  await recordActivity({
    userId,
    type: "PASSWORD_CHANGED",
    summary: "Password changed",
    ip: meta.ip,
  });

  return sessionToken;
}

export async function requestPasswordReset(
  input: ForgotPasswordInput,
  meta: RequestMeta,
): Promise<{ message: string }> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, fullName: true },
  });

  if (user) {
    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
      prisma.passwordResetToken.create({
        data: { tokenHash: hashToken(token), userId: user.id, expiresAt },
      }),
    ]);

    const resetUrl = `${env.APP_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
    try {
      await mailer.sendPasswordReset({
        to: user.email,
        fullName: user.fullName,
        resetUrl,
        expiresMinutes: Math.round(RESET_TOKEN_TTL_MS / 60_000),
      });
    } catch (error) {
      logger.error({ err: error, userId: user.id }, "Failed to deliver password reset email");
    }

    await recordActivity({
      userId: user.id,
      type: "PASSWORD_RESET_REQUESTED",
      summary: "Password reset requested",
      ip: meta.ip,
    });
  }

  // Identical response whether or not the account exists (SECURITY.md §2.2).
  return { message: PASSWORD_RESET_REQUEST_MESSAGE };
}

export async function resetPassword(
  input: ResetPasswordInput,
  meta: RequestMeta,
): Promise<{ message: string }> {
  const tokenHash = hashToken(input.token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, expiresAt: true, usedAt: true },
  });

  if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
    throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link is invalid or has expired.");
  }

  const passwordHash = await hashPassword(input.password);

  await prisma.$transaction(async (tx) => {
    // Claim the token atomically so two concurrent submissions cannot both
    // succeed (single-use enforcement).
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link is invalid or has expired.");
    }

    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash, passwordChangedAt: new Date() },
    });
    await tx.session.deleteMany({ where: { userId: record.userId } });
    await tx.passwordResetToken.deleteMany({
      where: { userId: record.userId, id: { not: record.id } },
    });
  });

  await recordActivity({
    userId: record.userId,
    type: "PASSWORD_RESET_COMPLETED",
    summary: "Password reset completed",
    ip: meta.ip,
  });

  return { message: "Password updated. You can now sign in with your new password." };
}
