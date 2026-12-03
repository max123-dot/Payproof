import { Router } from "express";
import type { HealthResponse } from "@payproof/shared";
import { prisma } from "../../database/prisma.js";
import { logger } from "../../lib/logger.js";

export const healthRouter = Router();

healthRouter.get("/health", async (_req, res) => {
  let database: HealthResponse["database"] = "up";

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    database = "down";
    logger.error({ err: error }, "Database health check failed");
  }

  const body: HealthResponse = {
    status: database === "up" ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database,
  };

  res.status(database === "up" ? 200 : 503).json({ data: body });
});
