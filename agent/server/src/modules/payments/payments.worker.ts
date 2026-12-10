import process from "node:process";
import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { logger } from "../../lib/logger.js";
import { createQdayChain } from "./qday.chain.js";
import { runWatcherOnce } from "./payments.service.js";
import { WatcherConfigurationError } from "./payments.types.js";

/**
 * Standalone read-only payment watcher.
 *
 * Run with `npm run worker:payments -w server` after setting
 * `QDAY_WATCHER_ENABLED=true`. It never signs, sends, or holds funds: only
 * `eth_*` reads are issued. Disabled configuration exits cleanly.
 */
if (!env.QDAY_WATCHER_ENABLED) {
  logger.info("Payment watcher is disabled (QDAY_WATCHER_ENABLED=false)");
  process.exit(0);
}

const chain = createQdayChain();
let running = true;
let timer: NodeJS.Timeout | null = null;
let delay = env.QDAY_WATCHER_POLL_INTERVAL_MS;

async function tick(): Promise<void> {
  if (!running) return;
  try {
    const result = await runWatcherOnce(chain);
    delay = env.QDAY_WATCHER_POLL_INTERVAL_MS;
    logger.info(result, "Payment watcher pass completed");
  } catch (error) {
    // Never let a transient RPC failure mark anything paid or stop the worker.
    delay = Math.min(delay * 2, 5 * 60_000);
    if (error instanceof WatcherConfigurationError) {
      logger.error({ err: error }, "Payment watcher configuration invalid; retrying");
    } else {
      logger.error({ err: error, retryInMs: delay }, "Payment watcher pass failed");
    }
  }
  if (running) timer = setTimeout(() => void tick(), delay);
}

async function shutdown(signal: string): Promise<void> {
  if (!running) return;
  running = false;
  if (timer) clearTimeout(timer);
  logger.info({ signal }, "Payment watcher stopping");
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

logger.info(
  {
    chainId: env.QDAY_CHAIN_ID,
    pollIntervalMs: env.QDAY_WATCHER_POLL_INTERVAL_MS,
    confirmations: env.QDAY_CONFIRMATIONS_REQUIRED,
  },
  "Payment watcher starting",
);
void tick();
