import { Router } from "express";
import { dashboardQuerySchema } from "@payproof/shared";
import { authenticate, requireAuth } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { getDashboard } from "./dashboard.service.js";

export const dashboardRouter = Router();

dashboardRouter.get(
  "/dashboard",
  authenticate,
  validateRequest({ query: dashboardQuerySchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId } = req.validated.query as { businessId?: string };
    const dashboard = await getDashboard(user.id, businessId);
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: dashboard });
  },
);
