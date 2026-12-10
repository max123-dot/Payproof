import { beforeEach, describe, expect, it } from "vitest";
import { API, createAgent, post, resetDatabase, signedInUser } from "./helpers.js";

beforeEach(resetDatabase);

describe("dashboard", () => {
  it("returns real data for a brand new account", async () => {
    const { agent, credentials } = await signedInUser();

    const response = await agent.get(`${API}/dashboard`);

    expect(response.status).toBe(200);
    const dashboard = response.body.data;
    expect(dashboard.user.email).toBe(credentials.email);
    expect(dashboard.business).toBeNull();
    expect(dashboard.stats).toEqual({ wallets: 0, invoices: 0, members: 0 });
    expect(dashboard.profileCompletion).toEqual({
      completed: 0,
      total: 4,
      percent: 0,
      missing: ["name", "description", "website", "contactEmail"],
    });
    expect(dashboard.recentActivity.map((event: { type: string }) => event.type)).toContain(
      "USER_LOGGED_IN",
    );
    expect(dashboard.securityNotices.map((notice: { id: string }) => notice.id)).toContain(
      "business-missing",
    );
  });

  it("reflects a business created moments ago", async () => {
    const { agent, credentials } = await signedInUser();

    await post(agent, credentials.csrf, "/businesses", {
      name: "Northwind Studio",
      description: "A design studio",
    }).expect(201);

    const response = await agent.get(`${API}/dashboard`);

    expect(response.status).toBe(200);
    const dashboard = response.body.data;
    expect(dashboard.business.name).toBe("Northwind Studio");
    expect(dashboard.stats.members).toBe(1);
    expect(dashboard.profileCompletion.percent).toBe(50);
    expect(dashboard.profileCompletion.missing).toEqual(["website", "contactEmail"]);
    expect(dashboard.securityNotices.map((notice: { id: string }) => notice.id)).toContain(
      "verification-not-started",
    );
    expect(dashboard.recentActivity.map((event: { type: string }) => event.type)).toContain(
      "BUSINESS_CREATED",
    );
  });

  it("requires authentication", async () => {
    const response = await createAgent().get(`${API}/dashboard`);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("dashboard business scoping", () => {
  it("scopes wallet and invoice counts to the requested business", async () => {
    const { signedInUser } = await import("./helpers.js");
    const { createBusinessFor, createInvoiceFor, linkWallet, newAccount } =
      await import("./phase-two-helpers.js");

    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const wallet = await linkWallet(agent, credentials.csrf, business.id, newAccount());
    await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);

    const response = await agent.get(`${API}/dashboard?businessId=${business.id}`).expect(200);
    expect(response.body.data.business.id).toBe(business.id);
    expect(response.body.data.stats).toMatchObject({ wallets: 1, invoices: 1, members: 1 });
  });

  it("returns 404 for a business the caller does not belong to", async () => {
    const { signedInUser } = await import("./helpers.js");
    const { createBusinessFor } = await import("./phase-two-helpers.js");

    const owner = await signedInUser();
    const ownerBusiness = await createBusinessFor(owner.agent, owner.credentials.csrf);

    const outsider = await signedInUser();
    const response = await outsider.agent.get(`${API}/dashboard?businessId=${ownerBusiness.id}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
