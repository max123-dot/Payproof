import { Router, type Request } from "express";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  idParamSchema,
  loginSchema,
  paginationSchema,
  registerSchema,
  resetPasswordSchema,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type LoginInput,
  type PaginationInput,
  type RegisterInput,
  type ResetPasswordInput,
} from "@payproof/shared";
import { env } from "../../config/env.js";
import {
  clearCsrfCookie,
  clearSessionCookie,
  readCookie,
  setCsrfCookie,
  setSessionCookie,
} from "../../lib/cookies.js";
import { createCsrfToken } from "../../lib/csrf.js";
import { clientIp, enforceRateLimit, limiters } from "../../lib/rate-limit.js";
import { hashToken } from "../../lib/tokens.js";
import { authenticate, requireAuth } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { toUserDto } from "../../utils/mappers.js";
import {
  changePassword,
  listSessions,
  loginUser,
  logoutUser,
  registerUser,
  requestPasswordReset,
  resetPassword,
  revokeSession,
  type RequestMeta,
} from "./auth.service.js";

export const authRouter = Router();

function meta(req: Request): RequestMeta {
  return {
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

/**
 * Issues (or refreshes) the signed double-submit token. The token is returned
 * in the body for the SPA to hold in memory; the HttpOnly cookie is what the
 * server compares against on mutating requests.
 */
authRouter.get("/auth/csrf", (_req, res) => {
  const csrfToken = createCsrfToken();
  setCsrfCookie(res, csrfToken);
  res.setHeader("Cache-Control", "no-store");
  res.json({ data: { csrfToken } });
});

authRouter.post("/auth/register", validateRequest({ body: registerSchema }), async (req, res) => {
  enforceRateLimit(limiters.registerIp, clientIp(req));
  const result = await registerUser(req.validated.body as RegisterInput, meta(req));
  res.status(201).json({ data: result });
});

authRouter.post("/auth/login", validateRequest({ body: loginSchema }), async (req, res) => {
  enforceRateLimit(limiters.loginIp, clientIp(req));
  const previousToken = readCookie(req, env.SESSION_COOKIE_NAME);
  const { user, sessionToken } = await loginUser(
    req.validated.body as LoginInput,
    meta(req),
    previousToken,
  );
  setSessionCookie(res, sessionToken);
  res.json({ data: { user } });
});

authRouter.post("/auth/logout", async (req, res) => {
  await logoutUser(readCookie(req, env.SESSION_COOKIE_NAME), meta(req));
  clearSessionCookie(res);
  clearCsrfCookie(res);
  res.json({ data: { message: "Signed out." } });
});

authRouter.get("/auth/me", authenticate, (req, res) => {
  const { user } = requireAuth(req);
  res.setHeader("Cache-Control", "no-store");
  res.json({ data: { user: toUserDto(user) } });
});

authRouter.post(
  "/auth/change-password",
  authenticate,
  validateRequest({ body: changePasswordSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const sessionToken = await changePassword(
      user.id,
      req.validated.body as ChangePasswordInput,
      meta(req),
    );
    setSessionCookie(res, sessionToken);
    res.json({
      data: { message: "Password updated. All other sessions were signed out." },
    });
  },
);

authRouter.get(
  "/auth/sessions",
  authenticate,
  validateRequest({ query: paginationSchema }),
  async (req, res) => {
    const { user, session } = requireAuth(req);
    const { page, limit } = req.validated.query as PaginationInput;
    const { sessions, total } = await listSessions(user.id, session.id, page, limit);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      data: sessions,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  },
);

authRouter.delete(
  "/auth/sessions/:id",
  authenticate,
  validateRequest({ params: idParamSchema }),
  async (req, res) => {
    const { user, session } = requireAuth(req);
    const { id } = req.validated.params as { id: string };
    const { currentRevoked } = await revokeSession(user.id, id, session.id, meta(req));
    if (currentRevoked) {
      clearSessionCookie(res);
    }
    res.json({ data: { message: "Session revoked.", currentRevoked } });
  },
);

authRouter.post(
  "/auth/forgot-password",
  validateRequest({ body: forgotPasswordSchema }),
  async (req, res) => {
    const { email } = req.validated.body as ForgotPasswordInput;
    enforceRateLimit(limiters.passwordResetIp, clientIp(req));
    enforceRateLimit(limiters.passwordResetAccount, hashToken(email));
    const result = await requestPasswordReset({ email }, meta(req));
    res.json({ data: result });
  },
);

authRouter.post(
  "/auth/reset-password",
  validateRequest({ body: resetPasswordSchema }),
  async (req, res) => {
    enforceRateLimit(limiters.passwordResetIp, clientIp(req));
    const result = await resetPassword(req.validated.body as ResetPasswordInput, meta(req));
    res.json({ data: result });
  },
);
