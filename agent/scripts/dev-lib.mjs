/**
 * Process-management helpers for `scripts/dev.mjs`.
 *
 * Everything here is intentionally free of top-level side effects so the
 * orchestration can be tested with fake ports, processes, and children.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import process from "node:process";

export const DEFAULT_PORTS = Object.freeze({ web: 5173, api: 4000 });
export const DEFAULT_STATE_FILE = ".local/dev.json";
export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 8_000;

export function stateFilePath(root) {
  return path.join(root, DEFAULT_STATE_FILE);
}

export function readStateFile(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeStateFile(file, state) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(temporary, file);
}

export function clearStateFile(file) {
  try {
    rmSync(file, { force: true });
  } catch {
    // A stale state file must never prevent shutdown.
  }
}

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists but belongs to another user.
    return error?.code === "EPERM";
  }
}

/** Best-effort details used to decide whether a PID belongs to this project. */
export function readProcessCwd(pid) {
  try {
    return readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    // /proc is Linux-only; the command line is still useful elsewhere.
    return null;
  }
}

/** Best-effort details used to decide whether a PID belongs to this project. */
export function readProcessDetails(pid) {
  if (!isProcessAlive(pid)) return null;

  let command = "";
  try {
    command = execFileSync("ps", ["-p", String(pid), "-o", "args="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    // The process may have exited between the liveness check and `ps`.
  }

  return { pid, command, cwd: readProcessCwd(pid) };
}

/** Self plus every ancestor, so preflight never mistakes itself for a duplicate. */
export function readProcessAncestors(pid = process.pid) {
  const ancestors = new Set([pid]);
  let current = pid;

  for (let depth = 0; depth < 32 && current > 1; depth += 1) {
    let parent;
    try {
      const status = readFileSync(`/proc/${current}/status`, "utf8");
      const match = /^PPid:\s+(\d+)$/m.exec(status);
      if (!match) break;
      parent = Number(match[1]);
    } catch {
      break;
    }
    if (!Number.isInteger(parent) || parent <= 0 || ancestors.has(parent)) break;
    ancestors.add(parent);
    current = parent;
  }

  return ancestors;
}

function readProcessTable(execFile = execFileSync) {
  const output = execFile("ps", ["-eo", "pid=,ppid=,args="], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

  return output
    .split("\n")
    .map((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
      return match ? { pid: Number(match[1]), ppid: Number(match[2]), command: match[3] } : null;
    })
    .filter((entry) => entry !== null);
}

const DEV_COMMAND_PATTERNS = [
  // npm wrapper: `npm run dev`, `npm run dev -w server`, or npm-cli.js.
  /^(?:\S*\/)?npm(?:\.cmd)?\s+run\s+dev(?:\s|$)/,
  /npm-cli\.js"?\s+run\s+dev(?:\s|$)/,
  // The orchestrator itself, including `sh -c node scripts/dev.mjs`.
  /(?:^|\s)(?:\S*\/)?node(?:\.exe)?\s+(?:\S*\/)?scripts\/dev\.mjs(?:\s|$)/,
  // tsx watch, either directly or through a shell wrapper.
  /(?:^|\s)tsx\s+watch(?:\s|$)/,
  /(?:^|\s)(?:\S*\/)?node\b.*\btsx\b.*\bwatch\b/,
  // Vite's binary; a plain `vite` in another project never matches here.
  /node_modules\/\.bin\/vite(?:\s|$)/,
  // The watched server entrypoint.
  /(?:^|\s)(?:\S*\/)?node\b.*\bsrc\/server\.ts(?:\s|$)/,
];

export function isDevCommand(command) {
  const normalized = normalizePath(command).trim();
  return DEV_COMMAND_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Finds every live PayProof development process, including watchers orphaned by
 * the old implementation that no longer own a port. Descendants of a verified
 * process (esbuild, the tsx child server) are included so cleanup is complete.
 */
export function listProjectProcesses({
  root,
  excludePids = readProcessAncestors(),
  execFile = execFileSync,
} = {}) {
  const table = readProcessTable(execFile);
  const excluded = new Set(excludePids);
  const selected = new Map();

  for (const entry of table) {
    if (excluded.has(entry.pid) || !isDevCommand(entry.command)) continue;
    const details = { pid: entry.pid, command: entry.command, cwd: readProcessCwd(entry.pid) };
    if (isPayProofProcess(details, root)) selected.set(entry.pid, details);
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of table) {
      if (selected.has(entry.pid) || excluded.has(entry.pid)) continue;
      if (!selected.has(entry.ppid)) continue;
      selected.set(entry.pid, {
        pid: entry.pid,
        command: entry.command,
        cwd: readProcessCwd(entry.pid),
      });
      changed = true;
    }
  }

  return [...selected.values()];
}

function normalizePath(value) {
  return (value ?? "").replaceAll("\\", "/").toLowerCase();
}

/**
 * A process belongs to PayProof when it runs inside this checkout or carries a
 * PayProof-specific marker. A generic `vite` command from another project must
 * never match.
 */
export function isPayProofProcess(details, root) {
  if (!details) return false;
  const rootPath = normalizePath(root).replace(/\/+$/, "");
  const cwd = normalizePath(details.cwd).replace(/\/+$/, "");
  const command = normalizePath(details.command);

  if (rootPath && (cwd === rootPath || cwd.startsWith(`${rootPath}/`))) return true;
  if (rootPath && command.includes(rootPath)) return true;
  return /(^|[/\\\s])payproof([/\\\s]|$)/i.test(command);
}

/** Parses `ss -ltnp` output for the PIDs listening on a single port. */
export function parseSsListeners(output, port) {
  const pids = new Set();
  const portPattern = new RegExp(`:${port}(?![0-9])`);

  for (const line of output.split("\n")) {
    if (!portPattern.test(line)) continue;
    for (const match of line.matchAll(/pid=(\d+)/g)) {
      pids.add(Number(match[1]));
    }
  }

  return [...pids];
}

/** Parses `lsof -Fpc` output (`p<pid>` lines). */
export function parseLsofListeners(output) {
  const pids = new Set();
  for (const line of output.split("\n")) {
    const match = /^p(\d+)$/.exec(line.trim());
    if (match) pids.add(Number(match[1]));
  }
  return [...pids];
}

/** Returns listener PIDs when the platform tools expose them. */
export function listPortListeners(port, { execFile = execFileSync } = {}) {
  try {
    const output = execFile("ss", ["-ltnpH"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return parseSsListeners(output, port);
  } catch {
    try {
      const output = execFile("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fpc"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      return parseLsofListeners(output);
    } catch {
      return [];
    }
  }
}

function probePort(port, host) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const finish = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(750, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

/** True when something accepts TCP connections on the port. */
export async function isPortOpen(port, hosts = ["127.0.0.1", "::1"]) {
  for (const host of hosts) {
    if (await probePort(port, host)) return true;
  }
  return false;
}

export async function inspectPort(
  port,
  { root, listListeners = listPortListeners, checkOpen = isPortOpen } = {},
) {
  const listenerPids = listListeners(port);
  const inUse = listenerPids.length > 0 ? true : await checkOpen(port);
  const owners = listenerPids
    .map((pid) => readProcessDetails(pid))
    .filter((details) => details !== null);
  const payProofOwners = owners.filter((details) => isPayProofProcess(details, root));

  return { port, inUse, owners, payProof: payProofOwners.length > 0, payProofOwners };
}

export function describePortInspection(inspection) {
  if (!inspection.inUse) return `Port ${inspection.port} is free.`;
  if (inspection.owners.length === 0) {
    return `Port ${inspection.port} is in use, but the listening process could not be identified.`;
  }
  const owners = inspection.owners
    .map((owner) => {
      const command = owner.command || "unknown command";
      const cwd = owner.cwd ? `, cwd ${owner.cwd}` : "";
      return `PID ${owner.pid} (${command}${cwd})`;
    })
    .join("; ");
  return `Port ${inspection.port} is in use by ${owners}.`;
}

async function probeHttp(url, timeoutMs, validate, { fetchImpl = fetch, sleep = delay } = {}) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(2_000) });
      if (await validate(response)) return true;
    } catch {
      // The server may still be compiling or starting; retry until the deadline.
    }
    await sleep(250);
  }

  return false;
}

export function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** The API is ready only when its health endpoint reports a healthy database. */
export function waitForApiReady(url, timeoutMs = 20_000, options = {}) {
  return probeHttp(
    url,
    timeoutMs,
    async (response) => {
      if (!response.ok) return false;
      const body = await response.json().catch(() => null);
      return body?.data?.status === "ok";
    },
    options,
  );
}

export function waitForWebReady(url, timeoutMs = 20_000, options = {}) {
  return probeHttp(url, timeoutMs, (response) => response.ok, options);
}

/**
 * Checks for a recorded PayProof instance and for occupied ports before any
 * child is launched. Never terminates anything: conflicts are reported so the
 * developer can decide what to stop.
 */
export async function preflight({
  root,
  statePath = stateFilePath(root),
  ports = DEFAULT_PORTS,
  readState = readStateFile,
  processAlive = isProcessAlive,
  processDetails = readProcessDetails,
  listProcesses = listProjectProcesses,
  inspect = (port) => inspectPort(port, { root }),
} = {}) {
  const state = readState(statePath);

  if (state) {
    if (Number.isInteger(state.pid) && processAlive(state.pid)) {
      const details = processDetails(state.pid);
      if (isPayProofProcess(details, root)) {
        const started = state.startedAt ? `, started ${state.startedAt}` : "";
        return {
          ok: false,
          code: "duplicate",
          state,
          message:
            `A PayProof development instance is already running (PID ${state.pid}${started}). ` +
            "Stop it with Ctrl+C in that terminal, or run `npm run dev:stop`.",
        };
      }
      // The PID was reused by an unrelated process: treat the record as stale.
      clearStateFile(statePath);
    } else {
      clearStateFile(statePath);
    }
  }

  const projectProcesses = listProcesses({ root });
  if (projectProcesses.length > 0) {
    const processes = projectProcesses
      .map((entry) => `PID ${entry.pid} (${entry.command || "unknown command"})`)
      .join("; ");
    return {
      ok: false,
      code: "duplicate",
      processes: projectProcesses,
      message:
        `A PayProof development process is already running: ${processes}. ` +
        "Stop it with Ctrl+C in that terminal, or run `npm run dev:stop`.",
    };
  }

  for (const [name, port] of Object.entries(ports)) {
    const inspection = await inspect(port);
    if (!inspection.inUse) continue;

    if (inspection.payProof) {
      return {
        ok: false,
        code: "payproof-port",
        inspection,
        message:
          `${describePortInspection(inspection)} It belongs to PayProof (${name}). ` +
          "Stop that instance with Ctrl+C or `npm run dev:stop` before starting again.",
      };
    }

    return {
      ok: false,
      code: "port-in-use",
      inspection,
      message:
        `${describePortInspection(inspection)} It is not a PayProof process (${name} port). ` +
        "Stop that application or change the configured port; PayProof will not kill it.",
    };
  }

  return { ok: true };
}

function childIsRunning(child) {
  return child.exitCode === null && child.signalCode === null;
}

/** Resolves true when the child exits before the timeout. */
export function waitForExit(child, timeoutMs) {
  if (!childIsRunning(child)) return Promise.resolve(true);

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve(false);
    }, timeoutMs);
    timer.unref?.();

    function onExit() {
      cleanup();
      resolve(true);
    }

    function cleanup() {
      clearTimeout(timer);
      child.removeListener?.("exit", onExit);
      child.off?.("exit", onExit);
    }

    child.once("exit", onExit);
  });
}

/**
 * Tracks every spawned child in its own process group (POSIX) so a single
 * signal reaches npm, tsx, Vite, and their grandchildren.
 */
export function createSupervisor({
  spawnImpl = spawn,
  killImpl = process.kill.bind(process),
  platform = process.platform,
  logger = console,
  cwd = process.cwd(),
} = {}) {
  const children = [];
  let shutdownPromise = null;

  function sendSignal(entry, signal) {
    const pid = entry.child.pid;
    if (!Number.isInteger(pid)) return;

    try {
      if (entry.group) killImpl(-pid, signal);
      else entry.child.kill(signal);
    } catch (error) {
      if (error?.code !== "ESRCH") throw error;
    }
  }

  function start(name, command, args, options = {}) {
    const child = spawnImpl(command, args, {
      cwd: options.cwd ?? cwd,
      stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...options.env },
      detached: platform !== "win32",
    });

    const entry = {
      name,
      child,
      group: platform !== "win32",
      finished: false,
    };
    children.push(entry);

    const prefix = `[${name}] `;
    child.stdout?.on("data", (chunk) => process.stdout.write(prefix + chunk.toString()));
    child.stderr?.on("data", (chunk) => process.stderr.write(prefix + chunk.toString()));

    const finish = (code, signal) => {
      if (entry.finished) return;
      entry.finished = true;
      options.onExit?.(code, signal);
    };

    child.once("exit", finish);
    child.once("error", (error) => {
      entry.error = error;
      options.onError?.(error);
      // A spawn failure may not produce an `exit` event on every platform.
      finish(null, null);
    });

    return entry;
  }

  async function terminate(entry, timeoutMs) {
    if (entry.finished || !childIsRunning(entry.child)) return;

    try {
      sendSignal(entry, "SIGTERM");
    } catch (error) {
      logger.error(`[${entry.name}] failed to send SIGTERM: ${error?.message ?? error}`);
      return;
    }

    if (await waitForExit(entry.child, timeoutMs)) return;

    logger.warn(`[${entry.name}] did not exit after ${timeoutMs}ms; sending SIGKILL`);
    try {
      sendSignal(entry, "SIGKILL");
    } catch (error) {
      logger.error(`[${entry.name}] failed to send SIGKILL: ${error?.message ?? error}`);
      return;
    }
    await waitForExit(entry.child, 1_000);
  }

  function shutdown({ timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS } = {}) {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = Promise.allSettled(children.map((entry) => terminate(entry, timeoutMs))).then(
      () => undefined,
    );
    return shutdownPromise;
  }

  /** Last-resort synchronous cleanup for `process.on("exit")`. */
  function killSync(signal = "SIGTERM") {
    for (const entry of children) {
      if (entry.finished || !childIsRunning(entry.child)) continue;
      try {
        sendSignal(entry, signal);
      } catch {
        // Nothing useful can be done while the process is exiting.
      }
    }
  }

  return { children, start, shutdown, killSync, sendSignal };
}

function childRecords(supervisor) {
  return supervisor.children
    .filter((entry) => !entry.finished && Number.isInteger(entry.child.pid))
    .map((entry) => ({
      name: entry.name,
      pid: entry.child.pid,
      group: entry.group,
    }));
}

/**
 * Orchestrates the shared build, API, and Vite. All failure paths funnel into
 * the same idempotent shutdown so a partially started environment is cleaned up.
 */
export function createDevRunner({
  root = process.cwd(),
  statePath = stateFilePath(root),
  ports = DEFAULT_PORTS,
  supervisor = createSupervisor({ cwd: root }),
  preflightImpl = preflight,
  logger = console,
  exit = (code) => {
    process.exitCode = code;
  },
  buildCommand = { command: "npm", args: ["run", "build", "-w", "@payproof/shared"] },
  apiCommand = { command: "npm", args: ["run", "dev", "-w", "server"] },
  webCommand = { command: "npm", args: ["run", "dev", "-w", "client"] },
  shutdownTimeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS,
  readinessTimeoutMs = 20_000,
  waitForApi = () =>
    waitForApiReady(`http://127.0.0.1:${ports.api}/api/v1/health`, readinessTimeoutMs),
  waitForWeb = () => waitForWebReady(`http://127.0.0.1:${ports.web}/`, readinessTimeoutMs),
  pid = process.pid,
  now = () => new Date().toISOString(),
} = {}) {
  let started = false;
  let shuttingDown = false;
  let stateActive = false;
  let shutdownPromise = null;
  let readyPromise = Promise.resolve();

  function saveState(status) {
    if (!stateActive) return;
    writeStateFile(statePath, {
      pid,
      status,
      startedAt,
      ports,
      children: childRecords(supervisor),
    });
  }

  const startedAt = now();

  function fail(message, code = 1) {
    logger.error(message);
    void shutdown(code);
  }

  async function spawnServices() {
    try {
      supervisor.start("api", apiCommand.command, apiCommand.args, {
        cwd: root,
        onExit: (code) => {
          if (shuttingDown) return;
          fail(`[api] exited unexpectedly with code ${code ?? "unknown"}.`, code ?? 1);
        },
        onError: (error) => {
          if (shuttingDown) return;
          fail(`[api] failed to start: ${error?.message ?? error}`, 1);
        },
      });
      saveState("starting");

      supervisor.start("web", webCommand.command, webCommand.args, {
        cwd: root,
        onExit: (code) => {
          if (shuttingDown) return;
          fail(`[web] exited unexpectedly with code ${code ?? "unknown"}.`, code ?? 1);
        },
        onError: (error) => {
          if (shuttingDown) return;
          fail(`[web] failed to start: ${error?.message ?? error}`, 1);
        },
      });
      saveState("starting");

      const [apiReady, webReady] = await Promise.all([waitForApi(), waitForWeb()]);
      if (shuttingDown) return;

      if (!apiReady) {
        fail(
          `The API did not become healthy within ${readinessTimeoutMs}ms. ` +
            "Check the [api] output above; a port conflict or startup error may be the cause.",
          1,
        );
        return;
      }
      if (!webReady) {
        fail(
          `Vite did not become ready within ${readinessTimeoutMs}ms. ` +
            "Check the [web] output above for a startup error.",
          1,
        );
        return;
      }

      saveState("running");
    } catch (error) {
      fail(`Failed to start development services: ${error?.message ?? error}`, 1);
    }
  }

  function spawnBuild() {
    supervisor.start("shared", buildCommand.command, buildCommand.args, {
      cwd: root,
      stdio: "inherit",
      onExit: (code) => {
        if (shuttingDown) return;
        if (code !== 0) {
          fail(`[shared] build failed with code ${code ?? "unknown"}.`, code ?? 1);
          return;
        }
        readyPromise = spawnServices();
      },
      onError: (error) => {
        if (shuttingDown) return;
        fail(`[shared] failed to start: ${error?.message ?? error}`, 1);
      },
    });
    saveState("building");
  }

  async function start() {
    if (started) return;
    started = true;

    const result = await preflightImpl({ root, statePath, ports });
    if (!result.ok) {
      logger.error(result.message);
      await shutdown(1);
      return;
    }

    stateActive = true;
    saveState("starting");
    spawnBuild();
  }

  function shutdown(code = 0) {
    if (shutdownPromise) return shutdownPromise;
    shuttingDown = true;

    shutdownPromise = (async () => {
      if (stateActive) {
        try {
          saveState("stopping");
        } catch {
          // The state file is advisory; shutdown must continue without it.
        }
      }

      try {
        await supervisor.shutdown({ timeoutMs: shutdownTimeoutMs });
      } catch (error) {
        logger.error(`Failed to stop child processes: ${error?.message ?? error}`);
      }

      if (stateActive) clearStateFile(statePath);
      exit(code);
    })();

    return shutdownPromise;
  }

  function handleSignal(signal) {
    if (shuttingDown) {
      logger.info(`Received ${signal} again; shutdown is already in progress.`);
      return;
    }
    logger.info(`Received ${signal}; stopping PayProof development processes...`);
    void shutdown(0);
  }

  return {
    start,
    shutdown,
    handleSignal,
    whenReady: () => readyPromise,
    killSync: () => supervisor.killSync(),
    get shuttingDown() {
      return shuttingDown;
    },
  };
}

async function waitForProcessesToExit(pids, { processAlive = isProcessAlive, timeoutMs, sleep }) {
  const deadline = Date.now() + timeoutMs;
  let remaining = pids.filter((pid) => processAlive(pid));

  while (remaining.length > 0 && Date.now() < deadline) {
    await sleep(100);
    remaining = remaining.filter((pid) => processAlive(pid));
  }

  return remaining;
}

/**
 * Stops a recorded instance. Every PID is verified as a PayProof process before
 * a signal is sent, so a recycled PID or another application is never touched.
 */
export async function stopDevInstance({
  root = process.cwd(),
  statePath = stateFilePath(root),
  ports = DEFAULT_PORTS,
  readState = readStateFile,
  processAlive = isProcessAlive,
  processDetails = readProcessDetails,
  listProcesses = listProjectProcesses,
  killImpl = process.kill.bind(process),
  inspect = (port) => inspectPort(port, { root }),
  timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  logger = console,
} = {}) {
  const state = readState(statePath);
  const candidates = [];
  const seen = new Set();

  function addCandidate(name, pid, group = false) {
    if (!Number.isInteger(pid) || seen.has(pid)) return;
    seen.add(pid);
    candidates.push({ name, pid, group });
  }

  if (state) {
    addCandidate("dev", state.pid, false);
    for (const child of state.children ?? []) {
      addCandidate(child.name ?? "child", child.pid, child.group === true);
    }
  }

  // Also find watchers left behind by older versions that no longer own a port
  // and were never written to a state file.
  for (const process of listProcesses({ root })) {
    addCandidate("dev", process.pid, false);
  }

  for (const [name, port] of Object.entries(ports)) {
    const inspection = await inspect(port);
    for (const owner of inspection.payProofOwners) {
      addCandidate(name, owner.pid, false);
    }
  }

  if (candidates.length === 0) {
    clearStateFile(statePath);
    return { stopped: false, reason: "not-running", skipped: [] };
  }

  const verified = [];
  const skipped = [];

  for (const candidate of candidates) {
    if (!processAlive(candidate.pid)) continue;
    const details = processDetails(candidate.pid);
    if (!isPayProofProcess(details, root)) {
      skipped.push(candidate);
      continue;
    }
    verified.push(candidate);
  }

  if (verified.length === 0) {
    clearStateFile(statePath);
    return { stopped: false, reason: "not-running", skipped };
  }

  for (const candidate of verified) {
    try {
      killImpl(candidate.group ? -candidate.pid : candidate.pid, "SIGTERM");
    } catch (error) {
      if (error?.code !== "ESRCH") {
        logger.error(`Failed to stop ${candidate.name} (PID ${candidate.pid}): ${error?.message}`);
      }
    }
  }

  const remaining = await waitForProcessesToExit(
    verified.map((candidate) => candidate.pid),
    { processAlive, timeoutMs, sleep },
  );

  for (const pid of remaining) {
    const candidate = verified.find((item) => item.pid === pid);
    if (!candidate) continue;
    logger.warn(`${candidate.name} (PID ${pid}) did not stop; sending SIGKILL.`);
    try {
      killImpl(candidate.group ? -pid : pid, "SIGKILL");
    } catch (error) {
      if (error?.code !== "ESRCH") {
        logger.error(`Failed to force-stop PID ${pid}: ${error?.message}`);
      }
    }
  }

  clearStateFile(statePath);
  return { stopped: true, skipped };
}
