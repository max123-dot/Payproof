import { Router } from "express";
import { authenticate, requireAuth } from "../../middleware/authenticate.js";
import { getDashboard } from "./dashboard.service.js";

export const dashboardRouter = Router();

dashboardRouter.get("/dashboard", authenticate, async (req, res) => {
  const { user } = requireAuth(req);
  const dashboard = await getDashboard(user.id);
  res.setHeader("Cache-Control", "no-store");
  res.json({ data: dashboard });
});
