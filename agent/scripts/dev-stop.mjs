/**
 * Stops a PayProof development instance recorded by `scripts/dev.mjs`.
 *
 * Only processes verified as belonging to this checkout are signalled. If no
 * state file exists, the configured ports are inspected for PayProof owners so
 * an instance left behind by an older version can still be stopped.
 */
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { DEFAULT_PORTS, stateFilePath, stopDevInstance } from "./dev-lib.mjs";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const apiPort = Number.parseInt(process.env.PORT ?? "", 10) || DEFAULT_PORTS.api;

const result = await stopDevInstance({
  root,
  statePath: stateFilePath(root),
  ports: { web: DEFAULT_PORTS.web, api: apiPort },
});

if (result.stopped) {
  console.log("Stopped PayProof development processes.");
} else if (result.reason === "not-running") {
  console.log("No PayProof development instance is running.");
}

if (result.skipped.length > 0) {
  console.warn(
    `Left ${result.skipped.length} process(es) untouched because they are not PayProof processes: ` +
      result.skipped.map((entry) => `${entry.name} (PID ${entry.pid})`).join(", "),
  );
}
