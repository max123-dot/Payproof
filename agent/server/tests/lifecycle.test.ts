import { EventEmitter } from "node:events";
import type { Server } from "node:http";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import {
  createServerLifecycle,
  markShuttingDown,
  resetShutdownStateForTests,
} from "../src/lifecycle.js";

class FakeServer extends EventEmitter {
  listening = false;
  listenCalls: number[] = [];
  closeCalls = 0;
  idleCloseCalls = 0;
  closeError: Error | undefined;

  listen(port: number): this {
    this.listenCalls.push(port);
    return this;
  }

  close(callback?: (error?: Error) => void): this {
    this.closeCalls += 1;
    this.listening = false;
    callback?.(this.closeError);
    return this;
  }

  closeIdleConnections(): void {
    this.idleCloseCalls += 1;
  }
}

const silentLogger = { info: vi.fn(), error: vi.fn() };

function asServer(server: FakeServer): Server {
  return server as unknown as Server;
}

function becomeListening(server: FakeServer): void {
  server.listening = true;
  server.emit("listening");
}

describe("server lifecycle", () => {
  it("starts jobs after listening and stops them before disconnecting", async () => {
    const server = new FakeServer();
    const events: string[] = [];

    const lifecycle = createServerLifecycle({
      server: asServer(server),
      port: 4_000,
      startJobs: () => {
        events.push("start-jobs");
        return () => {
          events.push("stop-jobs");
        };
      },
      disconnect: async () => {
        events.push("disconnect");
      },
      logger: silentLogger,
      exit: (code) => events.push(`exit:${code}`),
    });

    lifecycle.listen();
    expect(server.listenCalls).toEqual([4_000]);
    expect(events).toEqual([]);

    becomeListening(server);
    expect(events).toEqual(["start-jobs"]);

    await lifecycle.shutdown("SIGINT", 0);

    expect(events).toEqual(["start-jobs", "stop-jobs", "disconnect", "exit:0"]);
    expect(server.closeCalls).toBe(1);
    expect(server.idleCloseCalls).toBe(1);
  });

  it("runs cleanup and disconnects exactly once for repeated signals", async () => {
    const server = new FakeServer();
    const stopJobs = vi.fn();
    const disconnect = vi.fn(async () => undefined);
    const exit = vi.fn();

    const lifecycle = createServerLifecycle({
      server: asServer(server),
      port: 4_000,
      startJobs: () => stopJobs,
      disconnect,
      logger: silentLogger,
      exit,
    });

    lifecycle.listen();
    becomeListening(server);

    await Promise.all([
      lifecycle.shutdown("SIGINT", 0),
      lifecycle.shutdown("SIGTERM", 0),
      lifecycle.shutdown("SIGTERM", 1),
    ]);

    expect(stopJobs).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(server.closeCalls).toBe(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it("does not close a server that never listened", async () => {
    const server = new FakeServer();
    const disconnect = vi.fn(async () => undefined);
    const exit = vi.fn();
    const startJobs = vi.fn();

    const lifecycle = createServerLifecycle({
      server: asServer(server),
      port: 4_000,
      startJobs,
      disconnect,
      logger: silentLogger,
      exit,
    });

    await lifecycle.shutdown("SIGTERM", 0);

    expect(startJobs).not.toHaveBeenCalled();
    expect(server.closeCalls).toBe(0);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it("handles a listen failure without closing or starting jobs", async () => {
    const server = new FakeServer();
    const disconnect = vi.fn(async () => undefined);
    const exit = vi.fn();
    const startJobs = vi.fn();

    const lifecycle = createServerLifecycle({
      server: asServer(server),
      port: 4_000,
      startJobs,
      disconnect,
      logger: silentLogger,
      exit,
    });

    lifecycle.listen();
    server.emit("error", new Error("EADDRINUSE: address already in use :::4000"));
    await lifecycle.shutdown("listen-error", 1);

    expect(startJobs).not.toHaveBeenCalled();
    expect(server.closeCalls).toBe(0);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("shuts down safely when job initialization throws", async () => {
    const server = new FakeServer();
    const disconnect = vi.fn(async () => undefined);
    const exit = vi.fn();

    const lifecycle = createServerLifecycle({
      server: asServer(server),
      port: 4_000,
      startJobs: () => {
        throw new Error("job initialization failed");
      },
      disconnect,
      logger: silentLogger,
      exit,
    });

    lifecycle.listen();
    becomeListening(server);
    await lifecycle.shutdown("job-initialization-error", 1);

    expect(server.closeCalls).toBe(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("waits for an in-flight job stop before disconnecting", async () => {
    const server = new FakeServer();
    const events: string[] = [];
    let releaseJobs: () => void = () => undefined;
    const jobsStopped = new Promise<void>((resolve) => {
      releaseJobs = resolve;
    });

    const lifecycle = createServerLifecycle({
      server: asServer(server),
      port: 4_000,
      startJobs: () => async () => {
        events.push("stop-jobs-start");
        await jobsStopped;
        events.push("stop-jobs-done");
      },
      disconnect: async () => {
        events.push("disconnect");
      },
      logger: silentLogger,
      exit: (code) => events.push(`exit:${code}`),
    });

    lifecycle.listen();
    becomeListening(server);

    const shuttingDown = lifecycle.shutdown("SIGINT", 0);
    await Promise.resolve();
    expect(events).toEqual(["stop-jobs-start"]);

    releaseJobs();
    await shuttingDown;

    expect(events).toEqual(["stop-jobs-start", "stop-jobs-done", "disconnect", "exit:0"]);
  });

  it("rejects new requests once shutdown has started", async () => {
    markShuttingDown();
    try {
      const response = await request(createApp()).get("/api/v1/health");

      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(response.headers.connection).toBe("close");
    } finally {
      resetShutdownStateForTests();
    }
  });
});
