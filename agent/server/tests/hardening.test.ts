import { beforeEach, describe, expect, it } from "vitest";
import { API, createAgent, post, resetDatabase, signedInUser } from "./helpers.js";
import { createBusinessFor, newAccount } from "./phase-two-helpers.js";

beforeEach(resetDatabase);

describe("M7: dedicated rate limiters", () => {
  it("limits repeated verification of one public identifier", async () => {
    const anonymous = createAgent();
    const publicId = "a".repeat(43);

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await anonymous.get(`${API}/public/invoices/${publicId}`);
    }

    const blocked = await anonymous.get(`${API}/public/invoices/${publicId}`);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
  });

  it("limits wallet challenge creation per client", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await post(agent, credentials.csrf, `/businesses/${business.id}/wallets/challenges`, {
        address: account.address,
        chainId: 44005,
      });
    }

    const blocked = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/challenges`,
      { address: account.address, chainId: 44005 },
    );
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
  });
});
