/**
 * Starts the shared package build, the API, and the Vite dev server together.
 *
 * The runner refuses to start when a PayProof instance or an unrelated process
 * already owns a required port, and it always tears down every child process
 * group before exiting. See `scripts/dev-lib.mjs` for the testable pieces.
 */
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createDevRunner, DEFAULT_PORTS, stateFilePath } from "./dev-lib.mjs";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const apiPort = Number.parseInt(process.env.PORT ?? "", 10) || DEFAULT_PORTS.api;

const runner = createDevRunner({
  root,
  statePath: stateFilePath(root),
  ports: { web: DEFAULT_PORTS.web, api: apiPort },
  exit: (code) => process.exit(code),
});

process.on("SIGINT", () => runner.handleSignal("SIGINT"));
process.on("SIGTERM", () => runner.handleSignal("SIGTERM"));
process.on("SIGHUP", () => runner.handleSignal("SIGHUP"));

// If the event loop ends unexpectedly, never leave detached children behind.
process.on("exit", () => runner.killSync());

process.on("uncaughtException", (error) => {
  console.error(`[dev] uncaught exception: ${error?.stack ?? error}`);
  void runner.shutdown(1);
});

process.on("unhandledRejection", (reason) => {
  console.error(`[dev] unhandled rejection: ${reason?.stack ?? reason}`);
  void runner.shutdown(1);
});

await runner.start();
