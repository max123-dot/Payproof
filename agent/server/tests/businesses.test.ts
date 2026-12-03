import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import type { BusinessDto } from "@payproof/shared";
import { createApp } from "../src/app.js";
import { prisma } from "../src/database/prisma.js";
import { API, createAgent, patch, post, resetDatabase, signedInUser } from "./helpers.js";

beforeEach(resetDatabase);

async function createBusiness(
  agent: ReturnType<typeof createAgent>,
  csrf: string,
  body: Record<string, unknown> = { name: "Northwind Studio" },
): Promise<BusinessDto> {
  const response = await post(agent, csrf, "/businesses", body);
  expect(response.status).toBe(201);
  return response.body.data as BusinessDto;
}

describe("business creation and listing", () => {
  it("creates a business with the caller as OWNER and a stable slug", async () => {
    const { agent, credentials } = await signedInUser();

    const business = await createBusiness(agent, credentials.csrf, { name: "Café & Co." });

    expect(business).toMatchObject({
      name: "Café & Co.",
      slug: "cafe-co",
      role: "OWNER",
      verificationStatus: "NOT_STARTED",
      description: null,
    });

    const membership = await prisma.businessMember.findFirst({
      where: { businessId: business.id },
    });
    expect(membership?.role).toBe("OWNER");
  });

  it("keeps slugs unique when names collide", async () => {
    const { agent, credentials } = await signedInUser();

    const first = await createBusiness(agent, credentials.csrf, { name: "Acme" });
    const second = await createBusiness(agent, credentials.csrf, { name: "Acme" });

    expect(first.slug).toBe("acme");
    expect(second.slug).not.toBe(first.slug);
    expect(second.slug.startsWith("acme-")).toBe(true);
  });

  it("lists only the caller's memberships with pagination metadata", async () => {
    const owner = await signedInUser();
    const outsider = await signedInUser();
    await createBusiness(owner.agent, owner.credentials.csrf);

    const mine = await owner.agent.get(`${API}/businesses`);
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });

    const theirs = await outsider.agent.get(`${API}/businesses`);
    expect(theirs.status).toBe(200);
    expect(theirs.body.data).toHaveLength(0);
    expect(theirs.body.meta.total).toBe(0);
  });

  it("rejects a business name that is too short", async () => {
    const { agent, credentials } = await signedInUser();

    const response = await post(agent, credentials.csrf, "/businesses", { name: "A" });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(
      response.body.error.details.some((detail: { field: string }) => detail.field === "name"),
    ).toBe(true);
  });

  it("requires authentication", async () => {
    const response = await request(createApp()).get(`${API}/businesses`);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("tenant isolation", () => {
  it("returns 404 to non-members rather than confirming the business exists", async () => {
    const owner = await signedInUser();
    const outsider = await signedInUser();
    const business = await createBusiness(owner.agent, owner.credentials.csrf);

    const read = await outsider.agent.get(`${API}/businesses/${business.id}`);
    expect(read.status).toBe(404);
    expect(read.body.error.code).toBe("NOT_FOUND");

    const write = await patch(
      outsider.agent,
      outsider.credentials.csrf,
      `/businesses/${business.id}`,
      {
        name: "Hijacked",
      },
    );
    expect(write.status).toBe(404);

    const members = await outsider.agent.get(`${API}/businesses/${business.id}/members`);
    expect(members.status).toBe(404);

    const stillNamed = await prisma.business.findUnique({ where: { id: business.id } });
    expect(stillNamed?.name).toBe("Northwind Studio");
  });

  it("returns 404 for a well-formed id that does not exist", async () => {
    const { agent } = await signedInUser();
    const response = await agent.get(`${API}/businesses/00000000-0000-4000-8000-000000000000`);
    expect(response.status).toBe(404);
  });

  it("rejects a malformed id with a validation error", async () => {
    const { agent } = await signedInUser();
    const response = await agent.get(`${API}/businesses/not-a-uuid`);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("role-based editing", () => {
  it("lets members read but not edit, and administrators edit", async () => {
    const owner = await signedInUser();
    const business = await createBusiness(owner.agent, owner.credentials.csrf);

    const teammate = await signedInUser();
    const me = await teammate.agent.get(`${API}/auth/me`);
    const teammateId = me.body.data.user.id as string;

    await prisma.businessMember.create({
      data: { userId: teammateId, businessId: business.id, role: "MEMBER" },
    });

    const read = await teammate.agent.get(`${API}/businesses/${business.id}`);
    expect(read.status).toBe(200);
    expect(read.body.data.role).toBe("MEMBER");

    const denied = await patch(
      teammate.agent,
      teammate.credentials.csrf,
      `/businesses/${business.id}`,
      { name: "Renamed By Member" },
    );
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("FORBIDDEN");

    await prisma.businessMember.updateMany({
      where: { businessId: business.id, userId: teammateId },
      data: { role: "ADMIN" },
    });

    const allowed = await patch(
      teammate.agent,
      teammate.credentials.csrf,
      `/businesses/${business.id}`,
      { name: "Renamed By Admin" },
    );
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.name).toBe("Renamed By Admin");
  });

  it("never lets a client set verificationStatus", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusiness(agent, credentials.csrf);

    const response = await patch(agent, credentials.csrf, `/businesses/${business.id}`, {
      verificationStatus: "VERIFIED",
    });

    expect(response.status).toBe(422);

    const stored = await prisma.business.findUnique({ where: { id: business.id } });
    expect(stored?.verificationStatus).toBe("NOT_STARTED");
  });

  it("clears optional fields when null is sent", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusiness(agent, credentials.csrf, {
      name: "Northwind Studio",
      description: "Design studio",
      website: "https://northwind.test",
      contactEmail: "hello@northwind.test",
    });

    const cleared = await patch(agent, credentials.csrf, `/businesses/${business.id}`, {
      description: null,
      website: null,
      contactEmail: null,
    });

    expect(cleared.status).toBe(200);
    expect(cleared.body.data).toMatchObject({
      description: null,
      website: null,
      contactEmail: null,
    });
  });

  it("lists members for a business the caller belongs to", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusiness(agent, credentials.csrf);

    const response = await agent.get(`${API}/businesses/${business.id}/members`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].role).toBe("OWNER");
    expect(response.body.data[0].user).not.toHaveProperty("passwordHash");
  });
});
