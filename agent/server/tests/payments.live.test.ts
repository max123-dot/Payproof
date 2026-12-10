import { describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";
import { createQdayChain } from "../src/modules/payments/qday.chain.js";
import { verifyChainConfig } from "../src/modules/payments/payments.service.js";

/**
 * Opt-in smoke test against the real QDay Aevum testnet.
 *
 * Run with `cd server && QDAY_LIVE_TEST=1 npx vitest run tests/payments.live.test.ts`.
 * It only performs read calls; no funds move and no key is used. The default
 * suite skips it so CI never depends on a public RPC.
 */
const live = process.env.QDAY_LIVE_TEST === "1";

describe.skipIf(!live)("QDay Aevum testnet (live)", () => {
  it("matches the configured chain ID and token contract", async () => {
    const chain = createQdayChain();

    expect(await chain.getChainId()).toBe(env.QDAY_CHAIN_ID);
    await expect(verifyChainConfig(chain)).resolves.toBeUndefined();

    expect(await chain.getTokenSymbol(env.QDAY_TOKEN_ADDRESS)).toBe(env.QDAY_TOKEN_SYMBOL);
    expect(await chain.getTokenDecimals(env.QDAY_TOKEN_ADDRESS)).toBe(env.QDAY_TOKEN_DECIMALS);
  });

  it("reads a positive block height", async () => {
    const chain = createQdayChain();
    const latest = await chain.getBlockNumber();
    expect(latest).toBeGreaterThan(0n);
    expect(await chain.getBlockHash(latest)).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
