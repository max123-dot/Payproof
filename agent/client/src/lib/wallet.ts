import type { PublicNetworkConfig } from "@payproof/shared";

/** Minimal EIP-1193 surface; the app never imports a wallet SDK. */
export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

export class WalletError extends Error {
  readonly code?: number;

  constructor(message: string, code?: number) {
    super(message);
    this.name = "WalletError";
    this.code = code;
  }
}

const USER_REJECTED = 4001;
const UNKNOWN_CHAIN = 4902;

export function getInjectedProvider(): Eip1193Provider {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new WalletError(
      "No Ethereum wallet detected. Install a browser wallet that supports QDay and try again.",
    );
  }
  return window.ethereum;
}

export function toHexChainId(chainId: number): string {
  return `0x${chainId.toString(16)}`;
}

export async function requestWalletAccounts(provider: Eip1193Provider): Promise<string> {
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  if (!Array.isArray(accounts) || typeof accounts[0] !== "string") {
    throw new WalletError("The wallet did not return an account.");
  }
  return accounts[0];
}

export async function readWalletChainId(provider: Eip1193Provider): Promise<number> {
  const value = await provider.request({ method: "eth_chainId" });
  if (typeof value !== "string") {
    throw new WalletError("The wallet returned an invalid chain identifier.");
  }
  const chainId = Number.parseInt(value, 16);
  if (!Number.isSafeInteger(chainId) || chainId <= 0) {
    throw new WalletError("The wallet returned an invalid chain identifier.");
  }
  return chainId;
}

function errorCode(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "number" ? code : undefined;
  }
  return undefined;
}

/**
 * Ensures the wallet is on the configured QDay network. If the chain is
 * unknown to the wallet it is added first. Anything that leaves the wallet on
 * the wrong chain throws, so the caller can refuse to request a signature.
 */
export async function ensureQdayNetwork(
  provider: Eip1193Provider,
  network: PublicNetworkConfig,
): Promise<void> {
  const current = await readWalletChainId(provider);
  if (current === network.chainId) return;

  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: toHexChainId(network.chainId) }],
    });
  } catch (error) {
    if (errorCode(error) === USER_REJECTED) {
      throw new WalletError("You declined the network switch.", USER_REJECTED);
    }
    if (errorCode(error) !== UNKNOWN_CHAIN) {
      throw new WalletError(`Could not switch to ${network.chainName}.`);
    }

    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: toHexChainId(network.chainId),
          chainName: network.chainName,
          rpcUrls: [network.rpcUrl],
          blockExplorerUrls: [network.explorerUrl],
          nativeCurrency: { name: "QDAY", symbol: "QDAY", decimals: 18 },
        },
      ],
    });
  }

  const after = await readWalletChainId(provider);
  if (after !== network.chainId) {
    throw new WalletError(
      `Wrong network. Switch your wallet to ${network.chainName} (chain ${network.chainId}) and try again.`,
    );
  }
}

export async function signWalletMessage(
  provider: Eip1193Provider,
  address: string,
  message: string,
): Promise<string> {
  const signature = await provider.request({
    method: "personal_sign",
    params: [message, address],
  });
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{128,130}$/.test(signature)) {
    throw new WalletError("The wallet returned an invalid signature.");
  }
  return signature;
}

export function walletErrorMessage(error: unknown): string {
  if (error instanceof WalletError) return error.message;
  if (errorCode(error) === USER_REJECTED) return "You declined the request in your wallet.";
  if (error instanceof Error && /insufficient funds/i.test(error.message)) {
    return "Your wallet does not have enough tUSD8 (or gas) for this payment.";
  }
  if (error instanceof Error && error.message) return error.message;
  return "The wallet request could not be completed.";
}

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const HASH_PATTERN = /^0x[0-9a-fA-F]{64}$/;
const MAX_UINT256 = (1n << 256n) - 1n;

function assertAddress(value: string, label: string): string {
  if (!ADDRESS_PATTERN.test(value)) {
    throw new WalletError(`The ${label} is not a valid EVM address.`);
  }
  return value;
}

/** Left-pads a value to a 32-byte ABI word. */
function toWord(value: bigint): string {
  return value.toString(16).padStart(64, "0");
}

/**
 * Encodes the standard ERC-20 `transfer(address,uint256)` calldata locally.
 * BigInt is used end to end: no floating-point conversion can round the amount.
 */
export function encodeErc20Transfer(to: string, amountBaseUnits: bigint): `0x${string}` {
  assertAddress(to, "recipient address");
  if (amountBaseUnits <= 0n) {
    throw new WalletError("The payment amount must be greater than zero.");
  }
  if (amountBaseUnits > MAX_UINT256) {
    throw new WalletError("The payment amount is larger than the token supports.");
  }

  const addressWord = to.slice(2).toLowerCase().padStart(64, "0");
  return `0xa9059cbb${addressWord}${toWord(amountBaseUnits)}`;
}

export interface Erc20TransferRequest {
  tokenAddress: string;
  from: string;
  to: string;
  amountBaseUnits: bigint;
}

/**
 * Submits an exact-amount ERC-20 transfer through the injected wallet. The
 * wallet — never the app — signs it. The app only constructs calldata from the
 * invoice's frozen recipient, token, and base-unit amount.
 */
export async function sendErc20Transfer(
  provider: Eip1193Provider,
  request: Erc20TransferRequest,
): Promise<string> {
  const tokenAddress = assertAddress(request.tokenAddress, "token contract address");
  const from = assertAddress(request.from, "connected account");
  const data = encodeErc20Transfer(request.to, request.amountBaseUnits);

  let hash: unknown;
  try {
    hash = await provider.request({
      method: "eth_sendTransaction",
      params: [{ from, to: tokenAddress, data }],
    });
  } catch (error) {
    if (errorCode(error) === USER_REJECTED) {
      throw new WalletError("You declined the payment in your wallet.", USER_REJECTED);
    }
    if (error instanceof Error && /insufficient funds/i.test(error.message)) {
      throw new WalletError("Your wallet does not have enough tUSD8 (or gas) for this payment.");
    }
    throw new WalletError(
      error instanceof Error && error.message
        ? `The wallet could not submit the payment: ${error.message}`
        : "The wallet could not submit the payment.",
    );
  }

  if (typeof hash !== "string" || !HASH_PATTERN.test(hash)) {
    throw new WalletError("The wallet did not return a valid transaction hash.");
  }
  return hash;
}
