import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import {
  createDevRunner,
  createSupervisor,
  isDevCommand,
  isPayProofProcess,
  parseLsofListeners,
  parseSsListeners,
  preflight,
  readStateFile,
  stateFilePath,
  stopDevInstance,
  writeStateFile,
} from "./dev-lib.mjs";

const temporaryDirectories = [];
const silentLogger = { info() {}, error() {}, warn() {} };

function temporaryStatePath() {
  const directory = mkdtempSync(path.join(os.tmpdir(), "payproof-dev-"));
  temporaryDirectories.push(directory);
  return stateFilePath(directory);
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

class FakeChild extends EventEmitter {
  constructor(pid) {
    super();
    this.pid = pid;
    this.exitCode = null;
    this.signalCode = null;
    this.stdout = new EventEmitter();
    this.stderr = new EventEmitter();
  }

  emitExit(code = 0, signal = null) {
    if (this.exitCode !== null || this.signalCode !== null) return;
    this.exitCode = code;
    this.signalCode = signal;
    this.emit("exit", code, signal);
  }
}

function createHarness() {
  let nextPid = 2_000;
  const spawned = [];
  const byPid = new Map();
  const killCalls = [];

  const spawnImpl = (command, args, options) => {
    const child = new FakeChild(nextPid++);
    child.command = command;
    child.args = args;
    child.options = options;
    spawned.push(child);
    byPid.set(child.pid, child);
    return child;
  };

  const killImpl = (target, signal) => {
    killCalls.push({ target, signal });
    const child = byPid.get(Math.abs(target));
    child?.emitExit(null, signal);
  };

  return { spawned, killCalls, spawnImpl, killImpl };
}

function createRunner(
  harness,
  statePath,
  { preflightResult = { ok: true }, exit, ...overrides } = {},
) {
  const supervisor = createSupervisor({
    spawnImpl: harness.spawnImpl,
    killImpl: harness.killImpl,
    platform: "linux",
    logger: silentLogger,
    cwd: "/repo",
  });

  return createDevRunner({
    root: "/repo",
    statePath,
    ports: { web: 5173, api: 4000 },
    supervisor,
    preflightImpl: async () => preflightResult,
    logger: silentLogger,
    exit,
    waitForApi: async () => true,
    waitForWeb: async () => true,
    pid: 4_242,
    now: () => "2026-01-01T00:00:00.000Z",
    ...overrides,
  });
}

function captureExit() {
  const calls = [];
  return { calls, exit: (code) => calls.push(code) };
}

function freeInspection(port) {
  return { port, inUse: false, owners: [], payProof: false, payProofOwners: [] };
}

async function startWithServices(harness, statePath, exit) {
  const runner = createRunner(harness, statePath, { exit });
  await runner.start();
  assert.equal(harness.spawned.length, 1);
  harness.spawned[0].emitExit(0);
  assert.equal(harness.spawned.length, 3);
  await runner.whenReady();
  return runner;
}

test("starts the shared build, then the API and Vite", async () => {
  const statePath = temporaryStatePath();
  const harness = createHarness();
  const { calls, exit } = captureExit();

  const runner = await startWithServices(harness, statePath, exit);

  assert.deepEqual(harness.spawned[0].args, ["run", "build", "-w", "@payproof/shared"]);
  assert.deepEqual(harness.spawned[1].args, ["run", "dev", "-w", "server"]);
  assert.deepEqual(harness.spawned[2].args, ["run", "dev", "-w", "client"]);

  const state = readStateFile(statePath);
  assert.equal(state.pid, 4_242);
  assert.equal(state.status, "running");
  assert.equal(state.children.length, 2);

  runner.handleSignal("SIGINT");
  await runner.shutdown(0);

  assert.deepEqual(calls, [0]);
  assert.equal(readStateFile(statePath), null);
});

test("refuses to start when a PayProof instance is already recorded", async () => {
  const statePath = temporaryStatePath();
  writeStateFile(statePath, { pid: 1_111, startedAt: "2026-01-01T00:00:00.000Z" });

  const result = await preflight({
    root: "/repo",
    statePath,
    processAlive: (pid) => pid === 1_111,
    processDetails: () => ({ pid: 1_111, command: "node scripts/dev.mjs", cwd: "/repo" }),
    listProcesses: () => [],
    inspect: async (port) => freeInspection(port),
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, "duplicate");
  assert.match(result.message, /already running/);
  assert.match(result.message, /1111/);
  assert.equal(readStateFile(statePath).pid, 1_111);
});

test("ignores and removes a stale state file", async () => {
  const statePath = temporaryStatePath();
  writeStateFile(statePath, { pid: 9_999 });

  const result = await preflight({
    root: "/repo",
    statePath,
    processAlive: () => false,
    listProcesses: () => [],
    inspect: async (port) => freeInspection(port),
  });

  assert.equal(result.ok, true);
  assert.equal(readStateFile(statePath), null);
});

test("refuses to start when an orphaned watcher is still alive", async () => {
  const result = await preflight({
    root: "/repo",
    statePath: temporaryStatePath(),
    processAlive: () => false,
    listProcesses: () => [
      {
        pid: 333,
        command: "node tsx watch --clear-screen=false src/server.ts",
        cwd: "/repo/server",
      },
    ],
    inspect: async (port) => freeInspection(port),
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, "duplicate");
  assert.match(result.message, /333/);
  assert.match(result.message, /dev:stop/);
});

test("reports an unrelated process holding the frontend port", async () => {
  const inspection = {
    port: 5173,
    inUse: true,
    owners: [{ pid: 999, command: "python3 -m http.server 5173", cwd: "/tmp/other" }],
    payProof: false,
    payProofOwners: [],
  };

  const result = await preflight({
    root: "/repo",
    statePath: temporaryStatePath(),
    processAlive: () => false,
    listProcesses: () => [],
    inspect: async (port) => (port === 5173 ? inspection : freeInspection(port)),
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, "port-in-use");
  assert.match(result.message, /5173/);
  assert.match(result.message, /999/);
  assert.match(result.message, /not a PayProof process/);
});

test("reports an unrelated process holding the backend port", async () => {
  const inspection = {
    port: 4000,
    inUse: true,
    owners: [{ pid: 777, command: "node other-api.js", cwd: "/tmp/other-api" }],
    payProof: false,
    payProofOwners: [],
  };

  const result = await preflight({
    root: "/repo",
    statePath: temporaryStatePath(),
    processAlive: () => false,
    listProcesses: () => [],
    inspect: async (port) => (port === 4000 ? inspection : freeInspection(port)),
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, "port-in-use");
  assert.match(result.message, /4000/);
  assert.match(result.message, /777/);
});

test("reports a PayProof process holding a port without killing it", async () => {
  const inspection = {
    port: 5173,
    inUse: true,
    owners: [{ pid: 555, command: "vite", cwd: "/repo/client" }],
    payProof: true,
    payProofOwners: [{ pid: 555, command: "vite", cwd: "/repo/client" }],
  };

  const result = await preflight({
    root: "/repo",
    statePath: temporaryStatePath(),
    processAlive: () => false,
    listProcesses: () => [],
    inspect: async (port) => (port === 5173 ? inspection : freeInspection(port)),
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, "payproof-port");
  assert.match(result.message, /dev:stop/);
});

test("stops everything when Vite never becomes ready", async () => {
  const statePath = temporaryStatePath();
  const harness = createHarness();
  const { calls, exit } = captureExit();

  const runner = createRunner(harness, statePath, {
    exit,
    waitForWeb: async () => false,
  });

  await runner.start();
  harness.spawned[0].emitExit(0);
  await runner.whenReady();
  await runner.shutdown(1);

  assert.deepEqual(calls, [1]);
  assert.ok(harness.killCalls.some((call) => call.target === -harness.spawned[1].pid));
  assert.equal(readStateFile(statePath), null);
});

test("dev:stop leaves an unrelated process alone", async () => {
  const statePath = temporaryStatePath();
  writeStateFile(statePath, { pid: 8_888, children: [] });
  const killCalls = [];

  const result = await stopDevInstance({
    root: "/repo",
    statePath,
    processAlive: (pid) => pid === 8_888,
    processDetails: () => ({ pid: 8_888, command: "python3 -m http.server", cwd: "/tmp/other" }),
    listProcesses: () => [],
    inspect: async (port) => freeInspection(port),
    killImpl: (pid, signal) => killCalls.push({ pid, signal }),
    timeoutMs: 10,
    sleep: async () => undefined,
    logger: silentLogger,
  });

  assert.equal(result.stopped, false);
  assert.equal(result.skipped.length, 1);
  assert.deepEqual(killCalls, []);
});

test("stops the backend when Vite fails after the backend started", async () => {
  const statePath = temporaryStatePath();
  const harness = createHarness();
  const { calls, exit } = captureExit();

  const runner = await startWithServices(harness, statePath, exit);
  const api = harness.spawned[1];
  const web = harness.spawned[2];

  web.emitExit(1);
  await runner.shutdown(1);

  assert.deepEqual(calls, [1]);
  assert.ok(
    harness.killCalls.some((call) => call.target === -api.pid && call.signal === "SIGTERM"),
    "the API process group should receive SIGTERM",
  );
  assert.equal(readStateFile(statePath), null);
});

test("stops everything when the backend fails to start", async () => {
  const statePath = temporaryStatePath();
  const harness = createHarness();
  const { calls, exit } = captureExit();

  const runner = await startWithServices(harness, statePath, exit);
  const api = harness.spawned[1];
  const web = harness.spawned[2];

  api.emitExit(1);
  await runner.shutdown(1);

  assert.deepEqual(calls, [1]);
  assert.ok(harness.killCalls.some((call) => call.target === -web.pid));
  assert.equal(readStateFile(statePath), null);
});

test("Ctrl+C stops every child exactly once", async () => {
  const statePath = temporaryStatePath();
  const harness = createHarness();
  const { calls, exit } = captureExit();

  const runner = await startWithServices(harness, statePath, exit);
  runner.handleSignal("SIGINT");
  await runner.shutdown(0);

  assert.deepEqual(calls, [0]);
  const sigterms = harness.killCalls.filter((call) => call.signal === "SIGTERM");
  assert.equal(sigterms.length, 2);
});

test("repeated shutdown signals do not repeat cleanup", async () => {
  const statePath = temporaryStatePath();
  const harness = createHarness();
  const { calls, exit } = captureExit();

  const runner = await startWithServices(harness, statePath, exit);
  runner.handleSignal("SIGINT");
  runner.handleSignal("SIGTERM");
  runner.handleSignal("SIGTERM");
  await runner.shutdown(0);

  assert.deepEqual(calls, [0]);
  const sigterms = harness.killCalls.filter((call) => call.signal === "SIGTERM");
  assert.equal(sigterms.length, 2);
});

test("a clean restart succeeds after shutdown", async () => {
  const statePath = temporaryStatePath();
  const first = createHarness();
  const firstExit = captureExit();
  const runner = await startWithServices(first, statePath, firstExit.exit);

  runner.handleSignal("SIGINT");
  await runner.shutdown(0);
  assert.equal(readStateFile(statePath), null);

  const second = createHarness();
  const secondExit = captureExit();
  const restarted = createRunner(second, statePath, { exit: secondExit.exit });
  await restarted.start();
  second.spawned[0].emitExit(0);
  await restarted.whenReady();

  assert.equal(second.spawned.length, 3);
  assert.equal(readStateFile(statePath).status, "running");

  restarted.handleSignal("SIGINT");
  await restarted.shutdown(0);
});

test("a preflight failure never launches a child", async () => {
  const statePath = temporaryStatePath();
  const harness = createHarness();
  const { calls, exit } = captureExit();

  const runner = createRunner(harness, statePath, {
    exit,
    preflightResult: { ok: false, code: "duplicate", message: "already running" },
  });

  await runner.start();

  assert.equal(harness.spawned.length, 0);
  assert.deepEqual(calls, [1]);
  assert.equal(readStateFile(statePath), null);
});

test("distinguishes PayProof processes from unrelated Vite instances", () => {
  assert.equal(
    isPayProofProcess({ pid: 1, command: "node vite", cwd: "/home/other/app" }, "/repo"),
    false,
  );
  assert.equal(
    isPayProofProcess({ pid: 2, command: "node vite", cwd: "/repo/client" }, "/repo"),
    true,
  );
  assert.equal(
    isPayProofProcess({ pid: 3, command: "node /repo/scripts/dev.mjs", cwd: null }, "/repo"),
    true,
  );
});

test("recognizes dev commands without matching shells that mention them", () => {
  assert.equal(isDevCommand("npm run dev"), true);
  assert.equal(isDevCommand("npm run dev -w server"), true);
  assert.equal(isDevCommand("sh -c node scripts/dev.mjs"), true);
  assert.equal(isDevCommand("node /repo/node_modules/.bin/tsx watch src/server.ts"), true);
  assert.equal(isDevCommand("node /repo/node_modules/.bin/vite"), true);
  assert.equal(isDevCommand("/bin/bash -c cd /repo && (npm run dev > /tmp/log &)"), false);
  assert.equal(isDevCommand("sleep 0.5"), false);
  assert.equal(isDevCommand("node other-api.js"), false);
});

test("parses listener output without matching similar ports", () => {
  const ssOutput = [
    'LISTEN 0 511 127.0.0.1:4000 0.0.0.0:* users:(("node",pid=10,fd=1))',
    'LISTEN 0 511 127.0.0.1:40000 0.0.0.0:* users:(("node",pid=11,fd=1))',
    'LISTEN 0 511 [::]:5173 [::]:* users:(("node",pid=12,fd=1),("node",pid=13,fd=2))',
  ].join("\n");

  assert.deepEqual(parseSsListeners(ssOutput, 4000), [10]);
  assert.deepEqual(parseSsListeners(ssOutput, 5173), [12, 13]);
  assert.deepEqual(parseLsofListeners("p20\ncnode\np21\n"), [20, 21]);
});
