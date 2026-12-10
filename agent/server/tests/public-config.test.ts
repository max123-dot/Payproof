import { beforeEach, describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";
import { API, createAgent, resetDatabase } from "./helpers.js";

beforeEach(resetDatabase);

describe("M7: public network configuration", () => {
  it("serves the configured QDay network without secrets", async () => {
    const response = await createAgent().get(`${API}/public/network`).expect(200);

    expect(response.body.data).toEqual({
      chainId: env.QDAY_CHAIN_ID,
      chainName: env.QDAY_CHAIN_NAME,
      rpcUrl: env.QDAY_RPC_URL,
      explorerUrl: env.QDAY_EXPLORER_URL,
      tokenAddress: env.QDAY_TOKEN_ADDRESS,
      tokenSymbol: env.QDAY_TOKEN_SYMBOL,
      tokenDecimals: env.QDAY_TOKEN_DECIMALS,
      confirmationsRequired: env.QDAY_CONFIRMATIONS_REQUIRED,
    });

    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toMatch(/private|secret|mnemonic/i);
    expect(response.headers["cache-control"]).toContain("max-age=300");
  });
});
