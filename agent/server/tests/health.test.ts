import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { API } from "./helpers.js";

describe("health and error envelope", () => {
  it("reports database connectivity", async () => {
    const response = await request(createApp()).get(`${API}/health`);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: "ok",
      database: "up",
    });
    expect(typeof response.body.data.uptimeSeconds).toBe("number");
  });

  it("returns a structured 404 with a correlation id for unknown routes", async () => {
    const response = await request(createApp()).get(`${API}/does-not-exist`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.body.error.correlationId).toBeTruthy();
    expect(response.headers["x-request-id"]).toBe(response.body.error.correlationId);
  });

  it("does not advertise the framework and sets baseline security headers", async () => {
    const response = await request(createApp()).get(`${API}/health`);

    expect(response.headers["x-powered-by"]).toBeUndefined();
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("marks API responses as non-cacheable", async () => {
    const response = await request(createApp()).get(`${API}/health`);
    expect(response.headers["cache-control"]).toBe("no-store");
  });
});
