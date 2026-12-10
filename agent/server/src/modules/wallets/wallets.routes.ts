import { Router } from "express";
import {
  businessIdParamSchema,
  createWalletChallengeSchema,
  paginationSchema,
  verifyWalletChallengeSchema,
  walletIdParamSchema,
  type CreateWalletChallengeInput,
  type PaginationInput,
  type VerifyWalletChallengeInput,
} from "@payproof/shared";
import { authenticate, requireAuth } from "../../middleware/authenticate.js";
import { clientIp, limiters, rateLimit } from "../../lib/rate-limit.js";
import { validateRequest } from "../../middleware/validate.js";
import {
  createWalletChallenge,
  listWallets,
  revokeWallet,
  verifyWalletChallenge,
} from "./wallets.service.js";

/**
 * Wallet linking is a business-scoped resource, so every path carries
 * `:businessId` and the service re-reads membership from the database.
 *
 * CSRF protection and the API rate limiter are mounted globally on `/api/v1`
 * in app.ts, so the mutating routes below are protected by default.
 */
export const walletsRouter = Router();

walletsRouter.post(
  "/businesses/:businessId/wallets/challenges",
  authenticate,
  rateLimit(limiters.walletChallenge, clientIp),
  validateRequest({ params: businessIdParamSchema, body: createWalletChallengeSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId } = req.validated.params as { businessId: string };
    const challenge = await createWalletChallenge(
      user.id,
      businessId,
      req.validated.body as CreateWalletChallengeInput,
    );
    res.status(201).json({ data: challenge });
  },
);

walletsRouter.post(
  "/businesses/:businessId/wallets/verify",
  authenticate,
  rateLimit(limiters.walletVerify, clientIp),
  validateRequest({ params: businessIdParamSchema, body: verifyWalletChallengeSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId } = req.validated.params as { businessId: string };
    const wallet = await verifyWalletChallenge(
      user.id,
      businessId,
      req.validated.body as VerifyWalletChallengeInput,
    );
    res.status(201).json({ data: wallet });
  },
);

walletsRouter.get(
  "/businesses/:businessId/wallets",
  authenticate,
  validateRequest({ params: businessIdParamSchema, query: paginationSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId } = req.validated.params as { businessId: string };
    const { page, limit } = req.validated.query as PaginationInput;
    const { wallets, total } = await listWallets(user.id, businessId, page, limit);
    res.json({
      data: wallets,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  },
);

walletsRouter.delete(
  "/businesses/:businessId/wallets/:walletId",
  authenticate,
  validateRequest({ params: walletIdParamSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId, walletId } = req.validated.params as {
      businessId: string;
      walletId: string;
    };
    const wallet = await revokeWallet(user.id, businessId, walletId);
    res.json({ data: wallet });
  },
);
