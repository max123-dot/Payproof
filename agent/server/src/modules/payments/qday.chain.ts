import {
  createPublicClient,
  http,
  parseAbi,
  parseAbiItem,
  type Address,
  type Hash,
  type PublicClient,
} from "viem";
import { env } from "../../config/env.js";
import type { PaymentChain, TransferLog } from "./payments.types.js";

const transferEvent = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)",
);

const erc20MetadataAbi = parseAbi([
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
]);

/**
 * viem-backed read-only client for the configured QDay network. There is no
 * wallet client and no private key anywhere in this module: the watcher only
 * reads blocks, logs, and receipts.
 */
export function createQdayChain(client?: PublicClient): PaymentChain {
  const publicClient =
    client ??
    createPublicClient({
      transport: http(env.QDAY_RPC_URL, { timeout: 15_000, retryCount: 2 }),
    });

  return {
    async getChainId() {
      return publicClient.getChainId();
    },

    async getBlockNumber() {
      return publicClient.getBlockNumber();
    },

    async getBlockHash(blockNumber) {
      try {
        const block = await publicClient.getBlock({ blockNumber });
        return block.hash;
      } catch {
        return null;
      }
    },

    async getCode(address) {
      try {
        return (await publicClient.getCode({ address: address as Address })) ?? null;
      } catch {
        return null;
      }
    },

    async getTokenSymbol(address) {
      return publicClient.readContract({
        address: address as Address,
        abi: erc20MetadataAbi,
        functionName: "symbol",
      });
    },

    async getTokenDecimals(address) {
      const decimals = await publicClient.readContract({
        address: address as Address,
        abi: erc20MetadataAbi,
        functionName: "decimals",
      });
      return Number(decimals);
    },

    async getTransferLogs(fromBlock, toBlock, tokenAddress, recipients) {
      if (recipients.length === 0) return [];
      const logs = await publicClient.getLogs({
        address: tokenAddress as Address,
        event: transferEvent,
        args: { to: recipients.map((recipient) => recipient as Address) },
        fromBlock,
        toBlock,
      });

      return logs.flatMap((log) => {
        if (log.args.from === undefined || log.args.to === undefined) return [];
        if (log.args.value === undefined) return [];
        if (log.blockNumber === null || log.blockHash === null) return [];
        return [
          {
            txHash: log.transactionHash as Hash,
            logIndex: log.logIndex,
            from: log.args.from,
            to: log.args.to,
            value: log.args.value,
            blockNumber: log.blockNumber,
            blockHash: log.blockHash,
          } satisfies TransferLog,
        ];
      });
    },

    async getTransactionStatus(txHash) {
      try {
        const receipt = await publicClient.getTransactionReceipt({ hash: txHash as Hash });
        return receipt.status;
      } catch {
        // Not mined yet or the RPC failed: leave the observation for the next
        // poll instead of treating it as a failure.
        return null;
      }
    },
  };
}
