/**
 * Starts the API and the Vite dev server together without extra dependencies.
 * Output is prefixed per process; either child exiting stops both.
 */
import { spawn } from "node:child_process";
import process from "node:process";

const children = [];
let shuttingDown = false;

function run(name, command, args) {
  const child = spawn(command, args, {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
  const prefix = `[${name}] `;
  child.stdout.on("data", (chunk) => process.stdout.write(prefix + chunk.toString()));
  child.stderr.on("data", (chunk) => process.stderr.write(prefix + chunk.toString()));
  child.on("exit", (code) => {
    if (!shuttingDown) {
      console.error(`${prefix}exited with code ${code}`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exitCode = code;
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

// The shared package is consumed as compiled output, so build it once first.
const build = spawn("npm", ["run", "build", "-w", "@payproof/shared"], { stdio: "inherit" });
build.on("exit", (code) => {
  if (code !== 0) return shutdown(code ?? 1);
  run("api", "npm", ["run", "dev", "-w", "server"]);
  run("web", "npm", ["run", "dev", "-w", "client"]);
});
