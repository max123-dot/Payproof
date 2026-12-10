import { describe, expect, it, vi } from "vitest";
import { startSystemJobs } from "../src/modules/payments/payments.service.js";

const silentLogger = { info: vi.fn(), error: vi.fn() };

describe("Phase Two system jobs", () => {
  it("initializes at most once per process", async () => {
    const runOnce = vi.fn().mockResolvedValue({ expired: 0, purgedChallenges: 0 });

    const first = startSystemJobs({ runOnce, intervalMs: 60_000, logger: silentLogger });
    const second = startSystemJobs({ runOnce, intervalMs: 60_000, logger: silentLogger });

    expect(second).toBe(first);

    await first.stop();
  });

  it("awaits an in-flight tick before stop resolves", async () => {
    let releaseTick: () => void = () => undefined;
    const tickGate = new Promise<void>((resolve) => {
      releaseTick = resolve;
    });
    const runOnce = vi.fn(async () => {
      await tickGate;
      return { expired: 1, purgedChallenges: 0 };
    });

    const handle = startSystemJobs({ runOnce, intervalMs: 60_000, logger: silentLogger });

    let stopped = false;
    const stopping = handle.stop().then(() => {
      stopped = true;
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(stopped).toBe(false);

    releaseTick();
    await stopping;

    expect(stopped).toBe(true);
    expect(runOnce).toHaveBeenCalledTimes(1);
  });

  it("logs a failed tick without rejecting shutdown", async () => {
    const runOnce = vi.fn().mockRejectedValue(new Error("database unavailable"));
    const logger = { info: vi.fn(), error: vi.fn() };

    const handle = startSystemJobs({ runOnce, intervalMs: 60_000, logger });

    await vi.waitFor(() => expect(logger.error).toHaveBeenCalled());
    await expect(handle.stop()).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      "Phase Two system jobs failed",
    );
  });

  it("can be started again after a stop", async () => {
    const runOnce = vi.fn().mockResolvedValue({ expired: 0, purgedChallenges: 0 });

    const first = startSystemJobs({ runOnce, intervalMs: 60_000, logger: silentLogger });
    await first.stop();

    const second = startSystemJobs({ runOnce, intervalMs: 60_000, logger: silentLogger });
    expect(second).not.toBe(first);

    await second.stop();
  });
});
