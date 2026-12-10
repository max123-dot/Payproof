import { useState } from "react";
import { Link } from "react-router";
import { INVOICE_STATUSES, type InvoiceStatus } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { InvoiceStatusBadge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { InvoiceIcon, PlusIcon } from "@/components/ui/icons";
import { useBusinessSelection } from "@/features/businesses/business-context";
import { errorMessage } from "@/lib/form-errors";
import { formatDate, formatTokenAmount } from "@/lib/format";
import { useInvoices } from "./queries";

export default function InvoicesPage() {
  const { selectedBusiness } = useBusinessSelection();
  const businessId = selectedBusiness?.id;
  const [status, setStatus] = useState<InvoiceStatus | "">("");
  const invoicesQuery = useInvoices(businessId, 1, 50, status || undefined);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Payments"
        title="Invoices"
        description="Issue a request for a fixed amount and track its on-chain evidence."
        actions={
          selectedBusiness ? (
            <Link
              to="/app/invoices/new"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-white hover:bg-ink-soft"
            >
              <PlusIcon className="size-4" />
              New invoice
            </Link>
          ) : null
        }
      />

      {!selectedBusiness ? (
        <EmptyState
          icon={<InvoiceIcon className="size-5" />}
          title="Create a business first"
          description="Invoices belong to a business and are paid to one of its linked wallets."
          action={
            <Link to="/app/business" className="text-sm font-medium text-accent hover:underline">
              Go to business profile
            </Link>
          }
        />
      ) : (
        <Card>
          <CardHeader
            title="Issued invoices"
            description={`${invoicesQuery.data?.meta.total ?? 0} invoice(s) for ${selectedBusiness.name}.`}
            action={
              <label className="flex items-center gap-2 text-xs text-muted">
                Status
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value as InvoiceStatus | "")}
                  className="h-9 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
                >
                  <option value="">All</option>
                  {INVOICE_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            }
          />
          <CardBody className="p-0">
            {invoicesQuery.isPending ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : invoicesQuery.isError ? (
              <div className="p-5">
                <Alert tone="danger" title="Could not load invoices">
                  {errorMessage(invoicesQuery.error)}
                </Alert>
              </div>
            ) : invoicesQuery.data.invoices.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<InvoiceIcon className="size-5" />}
                  title="No invoices yet"
                  description="Create your first invoice; it starts as PENDING and can only become PAID from confirmed chain evidence."
                />
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {invoicesQuery.data.invoices.map((invoice) => (
                  <li key={invoice.id}>
                    <Link
                      to={`/app/invoices/${invoice.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-surface-sunken sm:px-6"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {invoice.description}
                        </p>
                        <p className="mt-1 text-xs text-muted">
                          {formatTokenAmount(invoice.amountBaseUnits, invoice.tokenDecimals)}{" "}
                          {invoice.tokenSymbol} · created {formatDate(invoice.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted">
                          expires {formatDate(invoice.expiresAt)}
                        </span>
                        <InvoiceStatusBadge status={invoice.status} />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
