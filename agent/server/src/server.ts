import { createServer } from "node:http";
import process from "node:process";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { disconnectPrisma } from "./database/prisma.js";
import { createServerLifecycle } from "./lifecycle.js";
import { logger } from "./lib/logger.js";
import { startSystemJobs } from "./modules/payments/payments.service.js";

const server = createServer(createApp());

const lifecycle = createServerLifecycle({
  server,
  port: env.PORT,
  logger,
  startJobs: () => (env.INVOICE_EXPIRY_JOB_ENABLED ? () => startSystemJobs().stop() : null),
  disconnect: disconnectPrisma,
  exit: (code) => process.exit(code),
});

process.on("SIGINT", () => void lifecycle.shutdown("SIGINT", 0));
process.on("SIGTERM", () => void lifecycle.shutdown("SIGTERM", 0));
process.on("SIGHUP", () => void lifecycle.shutdown("SIGHUP", 0));

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "Uncaught exception");
  void lifecycle.shutdown("uncaughtException", 1);
});

lifecycle.listen();
