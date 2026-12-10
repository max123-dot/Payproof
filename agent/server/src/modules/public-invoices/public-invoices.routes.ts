import { Router } from "express";
import { publicInvoiceParamSchema } from "@payproof/shared";
import { clientIp, limiters, rateLimit } from "../../lib/rate-limit.js";
import { validateRequest } from "../../middleware/validate.js";
import { getPublicInvoice } from "./public-invoices.service.js";

/**
 * Unauthenticated invoice verification.
 *
 * This router is mounted under `/api/v1` *after* the global CSRF middleware,
 * which is a no-op for safe methods, so a GET is unaffected. The global API
 * rate limiter also covers this route.
 *
 * Two dedicated buckets apply (M7): a coarse per-IP limiter and a tighter
 * per-public-identifier limiter, so one caller cannot enumerate identifiers or
 * hammer a single invoice.
 */
export const publicInvoicesRouter = Router();

publicInvoicesRouter.get(
  "/public/invoices/:publicId",
  rateLimit(limiters.publicVerify, clientIp),
  rateLimit(limiters.publicVerifyId, (req) =>
    typeof req.params.publicId === "string" ? req.params.publicId : "unknown",
  ),
  validateRequest({ params: publicInvoiceParamSchema }),
  async (req, res) => {
    const { publicId } = req.validated.params as { publicId: string };
    const invoice = await getPublicInvoice(publicId);
    res.json({ data: invoice });
  },
);
