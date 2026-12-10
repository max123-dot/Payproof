import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import {
  BUSINESS_EDIT_ROLES,
  type InvoiceEventResponse,
  type InvoiceEventType,
} from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { InvoiceStatusBadge, NeutralBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ExternalLinkIcon, InvoiceIcon } from "@/components/ui/icons";
import { useBusinessSelection } from "@/features/businesses/business-context";
import { usePublicNetwork } from "@/features/network/queries";
import { errorMessage } from "@/lib/form-errors";
import { formatDateTime, formatTokenAmount, shortenHash } from "@/lib/format";
import { useCancelInvoice, useInvoice } from "./queries";

const EVENT_LABELS: Record<InvoiceEventType, string> = {
  CREATED: "Invoice created",
  ISSUED: "Invoice issued",
  CANCELLED: "Invoice cancelled",
  EXPIRED: "Invoice expired",
  PAYMENT_SUBMITTED: "Payment observed — awaiting confirmations",
  PAYMENT_CONFIRMED: "Payment confirmed on chain",
  PAYMENT_REORG_REVIEW: "Chain reorg detected — under review",
};

function EventRow({ event }: { event: InvoiceEventResponse }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="mt-1.5 size-2 flex-none rounded-full bg-accent" />
      <div className="min-w-0">
        <p className="text-sm text-ink">{EVENT_LABELS[event.type]}</p>
        <p className="mt-0.5 text-xs text-muted">
          {event.actorType === "SYSTEM" ? "System" : "You"} · {formatDateTime(event.createdAt)}
        </p>
      </div>
    </li>
  );
}

export default function InvoiceDetailPage() {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const { selectedBusiness } = useBusinessSelection();
  const businessId = selectedBusiness?.id;
  const invoiceQuery = useInvoice(businessId, invoiceId);
  const networkQuery = usePublicNetwork();
  const cancelInvoice = useCancelInvoice(businessId, invoiceId);
  const { notify } = useToast();

  if (!selectedBusiness) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Payments" title="Invoice" />
        <EmptyState
          icon={<InvoiceIcon className="size-5" />}
          title="Create a business first"
          description="Invoices belong to a business."
        />
      </div>
    );
  }

  if (invoiceQuery.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Payments" title="Invoice" />
        <Card className="p-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-4 h-4 w-full max-w-md" />
        </Card>
      </div>
    );
  }

  if (invoiceQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Payments" title="Invoice" />
        <Alert tone="danger" title="Could not load invoice">
          {errorMessage(invoiceQuery.error)}
        </Alert>
      </div>
    );
  }

  const invoice = invoiceQuery.data;
  const canManage = BUSINESS_EDIT_ROLES.includes(selectedBusiness.role);
  const explorerUrl = networkQuery.data?.explorerUrl;

  async function handleCancel() {
    try {
      await cancelInvoice.mutateAsync();
      notify("Invoice cancelled.");
    } catch (error) {
      notify(errorMessage(error), "danger");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Payments"
        title={invoice.description}
        description={`Issued ${formatDateTime(invoice.createdAt)} · expires ${formatDateTime(invoice.expiresAt)}`}
        actions={
          <div className="flex items-center gap-2">
            <Link
              to="/app/invoices"
              className="inline-flex h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-sunken"
            >
              Back
            </Link>
            {canManage && invoice.status === "PENDING" ? (
              <Button
                variant="danger"
                loading={cancelInvoice.isPending}
                onClick={() => void handleCancel()}
              >
                Cancel invoice
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader
            title="Invoice"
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
              <Detail label="Customer" value={invoice.customerName ?? "Not provided"} />
              <Detail label="Customer email" value={invoice.customerEmail ?? "Not provided"} />
              <Detail label="Description" value={invoice.description} className="sm:col-span-2" />
              <Detail
                label="Content hash"
                value={invoice.contentHash}
                mono
                className="sm:col-span-2"
              />
              <Detail
                label="Paid at"
                value={invoice.paidAt ? formatDateTime(invoice.paidAt) : "Not paid"}
              />
              <Detail label="Confirmations" value={`${invoice.confirmations}`} />
              {invoice.txHash ? (
                <Detail
                  label="Transaction"
                  value={invoice.txHash}
                  mono
                  className="sm:col-span-2"
                  action={
                    explorerUrl ? (
                      <a
                        href={`${explorerUrl}/tx/${invoice.txHash}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                      >
                        View on explorer <ExternalLinkIcon className="size-3.5" />
                      </a>
                    ) : null
                  }
                />
              ) : null}
              <Detail
                label="Verification link"
                value={invoice.verificationUrl}
                className="sm:col-span-2"
                action={
                  <a
                    href={invoice.verificationUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    Open <ExternalLinkIcon className="size-3.5" />
                  </a>
                }
              />
            </dl>
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Event trail" description="Append-only invoice history." />
            <CardBody>
              {invoice.events.length === 0 ? (
                <p className="text-sm text-muted">No events recorded.</p>
              ) : (
                <ol className="space-y-4">
                  {invoice.events.map((event) => (
                    <EventRow key={event.id} event={event} />
                  ))}
                </ol>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Chain evidence"
              description="Observed ERC-20 transfers, matched by recipient, token and exact amount."
            />
            <CardBody className="p-0">
              {invoice.transactions.length === 0 ? (
                <p className="px-5 py-5 text-sm text-muted sm:px-6">No transfer observed yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {invoice.transactions.map((transaction) => (
                    <li key={transaction.id} className="space-y-2 px-5 py-4 sm:px-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs text-ink">
                          {shortenHash(transaction.txHash)}
                        </span>
                        <NeutralBadge>{transaction.state}</NeutralBadge>
                      </div>
                      <p className="text-xs text-muted">
                        Block {transaction.blockNumber} · {transaction.confirmations}{" "}
                        confirmation(s)
                      </p>
                      <p className="text-xs text-muted">
                        From {shortenHash(transaction.fromAddress, 6, 4)} ·{" "}
                        {formatTokenAmount(transaction.amountBaseUnits, invoice.tokenDecimals)}{" "}
                        {invoice.tokenSymbol}
                      </p>
                      {explorerUrl ? (
                        <a
                          href={`${explorerUrl}/tx/${transaction.txHash}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                        >
                          View transaction <ExternalLinkIcon className="size-3.5" />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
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
