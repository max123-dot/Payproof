import type { Server } from "node:http";

/**
 * Tracks whether the process has begun shutting down so the request pipeline
 * can refuse new work before Prisma and its pool are disconnected.
 */
let shuttingDown = false;

export function isShuttingDown(): boolean {
  return shuttingDown;
}

export function markShuttingDown(): void {
  shuttingDown = true;
}

/** Test helper; production code never resets this flag. */
export function resetShutdownStateForTests(): void {
  shuttingDown = false;
}

export type LifecycleState = "idle" | "listening" | "closing" | "closed";
export type StopJobs = () => Promise<void> | void;

export interface LifecycleLogger {
  info(payload: unknown, message?: string): void;
  error(payload: unknown, message?: string): void;
}

export interface ServerLifecycleOptions {
  server: Server;
  port: number;
  /** Returns the job stopper, or null when system jobs are disabled. */
  startJobs?: () => StopJobs | null | undefined;
  disconnect: () => Promise<void>;
  logger: LifecycleLogger;
  exit: (code: number) => void;
  timeoutMs?: number;
  onListening?: () => void;
}

export interface ServerLifecycle {
  listen(): void;
  shutdown(reason: string, code?: number): Promise<void>;
  readonly state: LifecycleState;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Owns the HTTP server and database lifecycle for the real server process.
 *
 * Guarantees:
 * - jobs start only after the socket is actually listening;
 * - jobs stop before Prisma is disconnected;
 * - `server.close()` runs only while the server is listening;
 * - repeated signals share one shutdown promise and one disconnect;
 * - a partial startup failure still runs the same bounded cleanup.
 */
export function createServerLifecycle({
  server,
  port,
  startJobs,
  disconnect,
  logger,
  exit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  onListening,
}: ServerLifecycleOptions): ServerLifecycle {
  let state: LifecycleState = "idle";
  let shutdownPromise: Promise<void> | null = null;
  let stopJobs: StopJobs | null = null;
  let jobsStarted = false;
  let disconnectPromise: Promise<void> | null = null;

  function onListenError(error: Error): void {
    server.removeListener("listening", onListeningHandler);
    logger.error({ err: error }, "HTTP server failed to listen");
    void shutdown("listen-error", 1);
  }

  function onListeningHandler(): void {
    server.removeListener("error", onListenError);
    state = "listening";

    try {
      stopJobs = startJobs?.() ?? null;
      jobsStarted = stopJobs !== null;
    } catch (error) {
      logger.error({ err: error }, "Failed to initialize Phase Two system jobs");
      void shutdown("job-initialization-error", 1);
      return;
    }

    logger.info({ port }, "PayProof API listening");
    onListening?.();
  }

  function listen(): void {
    if (state !== "idle") return;

    server.once("error", onListenError);
    server.once("listening", onListeningHandler);
    server.listen(port);
  }

  async function stopJobsOnce(): Promise<void> {
    if (!jobsStarted || stopJobs === null) return;
    const current = stopJobs;
    stopJobs = null;
    jobsStarted = false;

    try {
      await current();
    } catch (error) {
      logger.error({ err: error }, "Failed to stop Phase Two system jobs");
    }
  }

  async function closeServerOnce(): Promise<void> {
    // `server.close()` on a server that never listened produces
    // ERR_SERVER_NOT_RUNNING, which is exactly the noisy error we avoid.
    if (!server.listening) return;

    await new Promise<void>((resolve) => {
      server.close((error) => {
        if (error) {
          logger.error({ err: error }, "HTTP server did not close cleanly");
        }
        resolve();
      });
      server.closeIdleConnections?.();
    });
  }

  async function disconnectOnce(): Promise<void> {
    if (!disconnectPromise) {
      disconnectPromise = Promise.resolve()
        .then(() => disconnect())
        .catch((error: unknown) => {
          logger.error({ err: error }, "Prisma disconnect failed");
        });
    }
    await disconnectPromise;
  }

  async function runShutdown(reason: string, code: number): Promise<void> {
    state = "closing";
    markShuttingDown();
    logger.info({ reason }, "Shutting down");

    const forceTimer = setTimeout(() => {
      logger.error({ timeoutMs }, "Forced shutdown after timeout");
      exit(1);
    }, timeoutMs);
    forceTimer.unref?.();

    try {
      // Order matters: in-flight jobs may still query the database.
      await stopJobsOnce();
      await closeServerOnce();
      await disconnectOnce();
    } finally {
      clearTimeout(forceTimer);
    }

    state = "closed";
    exit(code);
  }

  function shutdown(reason: string, code = 0): Promise<void> {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = runShutdown(reason, code);
    return shutdownPromise;
  }

  return {
    listen,
    shutdown,
    get state() {
      return state;
    },
  };
}
