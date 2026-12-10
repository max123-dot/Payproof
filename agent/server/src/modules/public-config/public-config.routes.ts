import { Router } from "express";
import { env } from "../../config/env.js";
import { clientIp, limiters, rateLimit } from "../../lib/rate-limit.js";

/**
 * Public, non-secret network metadata. The SPA reads this to add/switch the
 * QDay chain and to format base units; network configuration is never
 * duplicated in the client bundle.
 */
export const publicConfigRouter = Router();

publicConfigRouter.get(
  "/public/network",
  rateLimit(limiters.publicVerify, clientIp),
  (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({
      data: {
        chainId: env.QDAY_CHAIN_ID,
        chainName: env.QDAY_CHAIN_NAME,
        rpcUrl: env.QDAY_RPC_URL,
        explorerUrl: env.QDAY_EXPLORER_URL,
        tokenAddress: env.QDAY_TOKEN_ADDRESS,
        tokenSymbol: env.QDAY_TOKEN_SYMBOL,
        tokenDecimals: env.QDAY_TOKEN_DECIMALS,
        confirmationsRequired: env.QDAY_CONFIRMATIONS_REQUIRED,
      },
    });
  },
);
