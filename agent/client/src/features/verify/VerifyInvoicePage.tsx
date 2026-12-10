import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { InvoiceStatusBadge, NeutralBadge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { ExternalLinkIcon, ShieldIcon } from "@/components/ui/icons";
import { usePublicNetwork } from "@/features/network/queries";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/form-errors";
import { formatDateTime, formatTokenAmount, shortenHash } from "@/lib/format";
import { CopyButton, PayInvoicePanel } from "./PayInvoicePanel";
import { usePublicInvoice } from "./queries";

const MAX_PAYMENT_POLL_MS = 10 * 60_000;

/**
 * Anonymous verification and payment. Only the server's allow-listed payload
 * is rendered; customer details, internal identifiers, and the internal wallet
 * ID never reach the browser for this route.
 */
export default function VerifyInvoicePage() {
  const { publicId } = useParams<{ publicId: string }>();
  const [watchingPayment, setWatchingPayment] = useState(false);
  const invoiceQuery = usePublicInvoice(publicId, { poll: watchingPayment });
  const networkQuery = usePublicNetwork();

  // A hard cap keeps a tab from polling forever if a transfer never confirms.
  useEffect(() => {
    if (!watchingPayment) return;
    const timer = window.setTimeout(() => setWatchingPayment(false), MAX_PAYMENT_POLL_MS);
    return () => window.clearTimeout(timer);
  }, [watchingPayment]);

  if (invoiceQuery.isPending) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-6">
        <Card className="p-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-4 h-4 w-full max-w-md" />
          <Skeleton className="mt-2 h-4 w-full max-w-sm" />
        </Card>
      </div>
    );
  }

  if (invoiceQuery.isError) {
    const notFound = invoiceQuery.error instanceof ApiError && invoiceQuery.error.status === 404;
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-6">
        {notFound ? (
          <EmptyState
            icon={<ShieldIcon className="size-5" />}
            title="Invoice not found"
            description="This verification link is unknown or has been removed. Check the link and try again."
            action={
              <Link to="/" className="text-sm font-medium text-accent hover:underline">
                Back to PayProof
              </Link>
            }
          />
        ) : (
          <Alert tone="danger" title="Could not verify this invoice">
            {errorMessage(invoiceQuery.error)}
          </Alert>
        )}
      </div>
    );
  }

  const invoice = invoiceQuery.data;
  const explorerUrl = networkQuery.data?.explorerUrl;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-5 py-10 sm:px-6">
      <div className="text-center">
        <p className="text-xs font-semibold tracking-[0.16em] text-accent uppercase">
          Public verification
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {invoice.issuer.businessName}
        </h1>
        <p className="mt-2 text-sm text-muted">
          This page shows the allow-listed facts PayProof recorded for the invoice. It does not
          expose customer details.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Invoice record"
          description={`Public ID ${invoice.publicId}`}
          action={<InvoiceStatusBadge status={invoice.status} />}
        />
        <CardBody>
          <dl className="grid gap-5 sm:grid-cols-2">
            <Detail
              label="Amount"
              value={`${formatTokenAmount(invoice.amountBaseUnits, invoice.tokenDecimals)} ${invoice.tokenSymbol}`}
            />
            <Detail label="Chain" value={String(invoice.chainId)} />
            <Detail
              label="Receiving address"
              value={invoice.recipientAddress}
              mono
              className="sm:col-span-2"
              action={<CopyButton value={invoice.recipientAddress} label="receiving address" />}
            />
            <Detail label="Issuer" value={invoice.issuer.businessName} />
            <Detail label="Created" value={formatDateTime(invoice.createdAt)} />
            <Detail label="Expires" value={formatDateTime(invoice.expiresAt)} />
            <Detail
              label="Paid at"
              value={invoice.paidAt ? formatDateTime(invoice.paidAt) : "Not paid"}
            />
            <Detail
              label="Content hash"
              value={invoice.contentHash}
              mono
              className="sm:col-span-2"
            />
            {invoice.txHash ? (
              <Detail
                label="Transaction"
                value={invoice.txHash}
                mono
                className="sm:col-span-2"
                action={
                  <>
                    <CopyButton value={invoice.txHash} label="transaction hash" />
                    {explorerUrl ? (
                      <a
                        href={`${explorerUrl}/tx/${invoice.txHash}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                      >
                        View on explorer <ExternalLinkIcon className="size-3.5" />
                      </a>
                    ) : null}
                  </>
                }
              />
            ) : null}
          </dl>
        </CardBody>
      </Card>

      <PayInvoicePanel
        invoice={invoice}
        network={networkQuery.data}
        explorerUrl={explorerUrl}
        onSubmitted={() => setWatchingPayment(true)}
      />

      <div className="flex flex-col items-center gap-3 text-center">
        <NeutralBadge>
          {invoice.status === "PAID" ? "Verified paid" : "Awaiting confirmed payment"}
        </NeutralBadge>
        <p className="max-w-xl text-xs text-muted">
          A PAID status means the payment watcher observed a matching ERC-20 transfer and it reached
          the required confirmations. A hash proves the record is unchanged; it is not a legal
          guarantee.
        </p>
        {invoice.txHash ? (
          <p className="font-mono text-[11px] text-muted">
            Transaction {shortenHash(invoice.txHash)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Detail({
  label,
  value,
  mono = false,
  className,
  action,
}: {
  label: string;
  value: string;
  mono?: boolean;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className={`mt-1 break-all text-sm text-ink ${mono ? "font-mono" : ""}`}>
        {value}
        {action ? <span className="ml-2 inline-block">{action}</span> : null}
      </dd>
    </div>
  );
}
