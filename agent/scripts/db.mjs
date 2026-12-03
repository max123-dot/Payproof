/**
 * Local PostgreSQL lifecycle helper.
 *
 * This machine has no root access and no system PostgreSQL, so Phase One
 * development uses official PostgreSQL 17.6 binaries extracted from the
 * Zonky embedded-postgres distribution into `.local/pg-dist`.
 *
 * Production deployments do not use this script: they set DATABASE_URL to a
 * managed PostgreSQL instance. See docs/architecture.md (Decision: local DB).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(import.meta.dirname, "..");
const LOCAL = path.join(ROOT, ".local");
const PG_DIST = path.join(LOCAL, "pg-dist");
const PG_DATA = path.join(LOCAL, "pgdata");
const PG_SOCKET = path.join(LOCAL, "pgsocket");
const PG_LOG = path.join(LOCAL, "pg.log");
const PORT = process.env.LOCAL_PG_PORT ?? "55432";

const env = { ...process.env, LD_LIBRARY_PATH: path.join(PG_DIST, "lib") };

function bin(name) {
  const file = path.join(PG_DIST, "bin", name);
  if (!existsSync(file)) {
    throw new Error(
      `PostgreSQL binary not found at ${file}. See docs/architecture.md for provisioning instructions.`,
    );
  }
  return file;
}

function run(name, args, options = {}) {
  return execFileSync(bin(name), args, { env, stdio: "inherit", ...options });
}

function status() {
  if (!existsSync(path.join(PG_DATA, "PG_VERSION"))) return "uninitialised";
  try {
    run("pg_ctl", ["-D", PG_DATA, "status"], { stdio: "pipe" });
    return "running";
  } catch {
    return "stopped";
  }
}

function setup() {
  mkdirSync(PG_SOCKET, { recursive: true });
  if (!existsSync(path.join(PG_DATA, "PG_VERSION"))) {
    console.log("Initialising local PostgreSQL cluster...");
    run("initdb", [
      "-D",
      PG_DATA,
      "-U",
      "payproof",
      "--auth=trust",
      "--encoding=UTF8",
      "--locale=C",
    ]);
  }
  if (status() !== "running") start();
  // Database creation is delegated to the server package, which already has
  // the `pg` driver installed (the embedded distribution omits createdb/psql).
  execFileSync("node", [path.join(ROOT, "scripts", "create-databases.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
  });
}

function start() {
  mkdirSync(PG_SOCKET, { recursive: true });
  if (status() === "running") {
    console.log("Local PostgreSQL already running.");
    return;
  }
  console.log(`Starting local PostgreSQL on port ${PORT}...`);
  run("pg_ctl", [
    "-D",
    PG_DATA,
    "-l",
    PG_LOG,
    "-o",
    `-p ${PORT} -k ${PG_SOCKET} -c listen_addresses=127.0.0.1`,
    "start",
  ]);
}

function stop() {
  if (status() !== "running") {
    console.log("Local PostgreSQL is not running.");
    return;
  }
  run("pg_ctl", ["-D", PG_DATA, "stop", "-m", "fast"]);
}

const command = process.argv[2] ?? "status";
const actions = { start, stop, status: () => console.log(status()), setup };
const action = actions[command];
if (!action) {
  console.error(`Unknown command: ${command}. Use start | stop | status | setup.`);
  process.exit(1);
}
action();
