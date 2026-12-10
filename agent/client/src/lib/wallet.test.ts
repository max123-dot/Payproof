import { describe, expect, it, vi } from "vitest";
import {
  encodeErc20Transfer,
  sendErc20Transfer,
  WalletError,
  type Eip1193Provider,
} from "./wallet";

const TOKEN = "0x456569838f1d43009A91ebA4263147Afd7233483";
const RECIPIENT = "0x1111111111111111111111111111111111111111";
const FROM = "0x2222222222222222222222222222222222222222";
const HASH = `0x${"ab".repeat(32)}`;

describe("encodeErc20Transfer", () => {
  it("encodes transfer(address,uint256) with exact base units", () => {
    expect(encodeErc20Transfer(RECIPIENT, 125_000_000n)).toBe(
      "0xa9059cbb" +
        RECIPIENT.slice(2).padStart(64, "0") +
        "0000000000000000000000000000000000000000000000000000000007735940",
    );
  });

  it("never rounds through floating point", () => {
    // Larger than Number.MAX_SAFE_INTEGER; a Number conversion would corrupt it.
    const amount = 9_007_199_254_740_993n;
    const encoded = encodeErc20Transfer(RECIPIENT, amount);
    expect(BigInt(`0x${encoded.slice(-64)}`)).toBe(amount);
  });

  it("rejects a zero amount, an oversized amount, and a malformed recipient", () => {
    expect(() => encodeErc20Transfer(RECIPIENT, 0n)).toThrow(WalletError);
    expect(() => encodeErc20Transfer(RECIPIENT, 1n << 256n)).toThrow(WalletError);
    expect(() => encodeErc20Transfer("0x1234", 1n)).toThrow(WalletError);
  });
});

describe("sendErc20Transfer", () => {
  it("asks the wallet to sign the exact transfer and returns its hash", async () => {
    const request = vi.fn(async () => HASH);
    const provider: Eip1193Provider = { request };

    const hash = await sendErc20Transfer(provider, {
      tokenAddress: TOKEN,
      from: FROM,
      to: RECIPIENT,
      amountBaseUnits: 125_000_000n,
    });

    expect(hash).toBe(HASH);
    expect(request).toHaveBeenCalledWith({
      method: "eth_sendTransaction",
      params: [
        {
          from: FROM,
          to: TOKEN,
          data:
            "0xa9059cbb" +
            RECIPIENT.slice(2).padStart(64, "0") +
            "0000000000000000000000000000000000000000000000000000000007735940",
        },
      ],
    });
  });

  it("reports a user rejection distinctly", async () => {
    const provider: Eip1193Provider = {
      request: vi.fn(async () => {
        throw Object.assign(new Error("User rejected"), { code: 4001 });
      }),
    };

    await expect(
      sendErc20Transfer(provider, {
        tokenAddress: TOKEN,
        from: FROM,
        to: RECIPIENT,
        amountBaseUnits: 1n,
      }),
    ).rejects.toThrow("You declined the payment in your wallet.");
  });

  it("rejects a malformed transaction hash from the wallet", async () => {
    const provider: Eip1193Provider = { request: vi.fn(async () => "0x1234") };

    await expect(
      sendErc20Transfer(provider, {
        tokenAddress: TOKEN,
        from: FROM,
        to: RECIPIENT,
        amountBaseUnits: 1n,
      }),
    ).rejects.toThrow("The wallet did not return a valid transaction hash.");
  });
});
