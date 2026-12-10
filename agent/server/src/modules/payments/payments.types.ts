import type { Address, Hash } from "viem";

/** A normalized ERC-20 `Transfer` log observed by the watcher. */
export interface TransferLog {
  txHash: Hash;
  logIndex: number;
  from: Address;
  to: Address;
  value: bigint;
  blockNumber: bigint;
  blockHash: Hash;
}

/**
 * The narrow chain surface the watcher needs. Keeping it an interface lets the
 * tests drive every branch (confirmations, reorgs, RPC failures) without a
 * network or a live node.
 */
export interface PaymentChain {
  getChainId(): Promise<number>;
  getBlockNumber(): Promise<bigint>;
  getBlockHash(blockNumber: bigint): Promise<string | null>;
  getCode(address: string): Promise<string | null>;
  getTokenSymbol(address: string): Promise<string>;
  getTokenDecimals(address: string): Promise<number>;
  getTransferLogs(
    fromBlock: bigint,
    toBlock: bigint,
    tokenAddress: string,
    recipients: string[],
  ): Promise<TransferLog[]>;
  getTransactionStatus(txHash: string): Promise<"success" | "reverted" | null>;
}

/** Thrown when the live chain does not match the configured network/token. */
export class WatcherConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WatcherConfigurationError";
  }
}
