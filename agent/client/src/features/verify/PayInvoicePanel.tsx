import { useEffect, useState } from "react";
import type { PublicInvoiceResponse, PublicNetworkConfig } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ExternalLinkIcon, WalletIcon } from "@/components/ui/icons";
import { formatDateTime, formatTokenAmount, shortenHash } from "@/lib/format";
import {
  ensureQdayNetwork,
  getInjectedProvider,
  readWalletChainId,
  requestWalletAccounts,
  sendErc20Transfer,
  walletErrorMessage,
} from "@/lib/wallet";

const BASE_UNITS_PATTERN = /^[1-9][0-9]{0,77}$/;

function parseBaseUnits(value: string): bigint | null {
  if (!BASE_UNITS_PATTERN.test(value)) return null;
  return BigInt(value);
}

interface PayInvoicePanelProps {
  invoice: PublicInvoiceResponse;
  network: PublicNetworkConfig | undefined;
  explorerUrl: string | undefined;
  /** Starts backend polling once a wallet has submitted a transfer. */
  onSubmitted: () => void;
}

/**
 * Customer-initiated payment. The wallet signs; this component only builds an
 * exact ERC-20 transfer from the invoice's frozen recipient, token, and amount.
 * "Paid" is never inferred here — only the backend watcher may set it.
 */
export function PayInvoicePanel({
  invoice,
  network,
  explorerUrl,
  onSubmitted,
}: PayInvoicePanelProps) {
  const [account, setAccount] = useState<string | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mountedAt] = useState(() => Date.now());

  // Silently pick up an already-authorised account; never prompt on load.
  useEffect(() => {
    const provider = typeof window === "undefined" ? undefined : window.ethereum;
    if (!provider) return;

    let cancelled = false;
    void (async () => {
      try {
        const accounts = await provider.request({ method: "eth_accounts" });
        if (cancelled || !Array.isArray(accounts) || typeof accounts[0] !== "string") return;
        const chainId = await readWalletChainId(provider);
        if (!cancelled) {
          setAccount(accounts[0]);
          setWalletChainId(chainId);
        }
      } catch {
        // A missing or locked wallet is handled by the connect button.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const amount = parseBaseUnits(invoice.amountBaseUnits);
  const expired = new Date(invoice.expiresAt).getTime() <= mountedAt;
  const wrongNetwork =
    account !== null && network !== undefined && walletChainId !== network.chainId;
  const payable =
    invoice.status === "PENDING" &&
    !expired &&
    amount !== null &&
    network !== undefined &&
    network.tokenAddress !== null;

  async function handleConnect() {
    setError(null);
    setConnecting(true);
    try {
      const provider = getInjectedProvider();
      const address = await requestWalletAccounts(provider);
      const chainId = await readWalletChainId(provider);
      setAccount(address);
      setWalletChainId(chainId);
    } catch (caught) {
      setError(walletErrorMessage(caught));
    } finally {
      setConnecting(false);
    }
  }

  async function handleSwitchNetwork() {
    if (!network) return;
    setError(null);
    setConnecting(true);
    try {
      const provider = getInjectedProvider();
      await ensureQdayNetwork(provider, network);
      setWalletChainId(await readWalletChainId(provider));
    } catch (caught) {
      setError(walletErrorMessage(caught));
    } finally {
      setConnecting(false);
    }
  }

  async function handlePay() {
    if (!account || !network?.tokenAddress || amount === null) return;
    // Guard against a double click or a second invocation racing the first.
    if (submitting || txHash) return;
    if (new Date(invoice.expiresAt).getTime() <= Date.now()) {
      setError("This invoice has expired. Ask the issuer for a new invoice.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const provider = getInjectedProvider();

      // Re-verify the chain and account immediately before submission; the
      // user may have switched either since connecting.
      const chainId = await readWalletChainId(provider);
      setWalletChainId(chainId);
      if (chainId !== network.chainId) {
        setError(`Wrong network. Switch your wallet to ${network.chainName} and try again.`);
        return;
      }

      const accounts = await provider.request({ method: "eth_accounts" });
      if (!Array.isArray(accounts) || !accounts.includes(account)) {
        setAccount(null);
        setWalletChainId(null);
        setError("Your wallet account changed. Connect the wallet again to continue.");
        return;
      }

      const hash = await sendErc20Transfer(provider, {
        tokenAddress: network.tokenAddress,
        from: account,
        to: invoice.recipientAddress,
        amountBaseUnits: amount,
      });
      setTxHash(hash);
      onSubmitted();
    } catch (caught) {
      setError(walletErrorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={
          invoice.status === "PAID"
            ? "Payment verified"
            : invoice.status === "PENDING"
              ? "Pay this invoice"
              : "Invoice payment"
        }
        description="Payments are matched by recipient, network, token, and the exact amount. Send from your own wallet."
      />
      <CardBody className="space-y-5">
        {invoice.status === "PAID" ? (
          <Alert tone="success" title="Payment confirmed">
            The payment watcher verified this transfer and it reached the required confirmations.
            {invoice.paidAt ? ` Paid ${formatDateTime(invoice.paidAt)}.` : ""}
          </Alert>
        ) : invoice.status === "EXPIRED" || invoice.status === "CANCELLED" ? (
          <Alert tone="warning" title={`Invoice ${invoice.status.toLowerCase()}`}>
            This invoice can no longer be paid through this page. Contact the issuer for a new
            invoice.
          </Alert>
        ) : null}

        <dl className="grid gap-5 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-muted">Amount due</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              {formatTokenAmount(invoice.amountBaseUnits, invoice.tokenDecimals)}{" "}
              <span className="text-base font-medium text-muted">{invoice.tokenSymbol}</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">Network</dt>
            <dd className="mt-1 text-sm text-ink">
              {network
                ? `${network.chainName} (chain ${network.chainId})`
                : `Chain ${invoice.chainId}`}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-muted">Receiving address</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-sm text-ink">
                {invoice.recipientAddress}
              </span>
              <CopyButton value={invoice.recipientAddress} label="receiving address" />
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">Invoice expires</dt>
            <dd className="mt-1 text-sm text-ink">{formatDateTime(invoice.expiresAt)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">Token contract</dt>
            <dd className="mt-1 break-all font-mono text-sm text-ink">
              {network?.tokenAddress ?? "Configured by the issuer"}
            </dd>
          </div>
        </dl>

        {invoice.status === "PENDING" ? (
          <div className="space-y-4 border-t border-line pt-5">
            {error ? (
              <Alert tone="danger" title="Payment not sent">
                {error}
              </Alert>
            ) : null}

            {!account ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted">
                  Connect a wallet on QDay to review and approve the transfer. Your keys never leave
                  your wallet.
                </p>
                <Button
                  onClick={() => void handleConnect()}
                  loading={connecting}
                  disabled={!payable}
                  className="shrink-0"
                >
                  <WalletIcon className="size-4" />
                  Connect wallet
                </Button>
              </div>
            ) : wrongNetwork ? (
              <Alert tone="warning" title="Wrong network">
                Your wallet is on chain {walletChainId ?? "unknown"}. Switch to{" "}
                {network?.chainName ?? `chain ${invoice.chainId}`} before paying.
                <div className="mt-3">
                  <Button size="sm" onClick={() => void handleSwitchNetwork()} loading={connecting}>
                    Switch to {network?.chainName ?? "QDay"}
                  </Button>
                </div>
              </Alert>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted">
                  Connected as <span className="font-mono text-ink">{shortenHash(account)}</span>.
                  Your wallet will ask you to approve the exact transfer below.
                </p>
                <Button
                  onClick={() => void handlePay()}
                  loading={submitting}
                  disabled={!payable || submitting || txHash !== null}
                  size="lg"
                >
                  {txHash
                    ? "Payment submitted"
                    : submitting
                      ? "Waiting for wallet approval…"
                      : `Pay ${formatTokenAmount(invoice.amountBaseUnits, invoice.tokenDecimals)} ${invoice.tokenSymbol}`}
                </Button>
                {!payable ? (
                  <p className="text-xs text-muted">
                    {amount === null
                      ? "The invoice amount is not a valid base-unit integer."
                      : expired
                        ? "This invoice has expired."
                        : "Payment details are unavailable. Refresh the page or contact the issuer."}
                  </p>
                ) : null}
              </div>
            )}

            {txHash ? (
              <Alert tone="info" title="Transaction submitted">
                <p>
                  Waiting for the payment watcher to confirm the transfer. This page refreshes
                  automatically; do not close it if you want to watch the status.
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="break-all font-mono text-xs">{txHash}</span>
                  <CopyButton value={txHash} label="transaction hash" />
                  {explorerUrl ? (
                    <a
                      href={`${explorerUrl}/tx/${txHash}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      View on explorer <ExternalLinkIcon className="size-3.5" />
                    </a>
                  ) : null}
                </p>
                <p className="mt-2 text-xs text-muted">
                  A submitted hash is not a payment. The invoice stays pending until the backend
                  verifies the exact transfer and required confirmations. If it does not clear, the
                  transfer may not have matched this invoice.
                </p>
              </Alert>
            ) : null}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="rounded-md border border-line-strong px-2 py-0.5 text-[11px] font-medium text-ink-soft transition-colors hover:bg-surface-sunken focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      aria-label={`Copy ${label}`}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
