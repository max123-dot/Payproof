import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { BUSINESS_EDIT_ROLES } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardFooter, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, TextareaField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { InvoiceIcon, WalletIcon } from "@/components/ui/icons";
import { useBusinessSelection } from "@/features/businesses/business-context";
import { usePublicNetwork } from "@/features/network/queries";
import { useWallets } from "@/features/wallets/queries";
import { applyApiFieldErrors, correlationIdOf, errorMessage } from "@/lib/form-errors";
import { invoiceFormSchema, toInvoicePayload, type InvoiceFormValues } from "./form-schemas";
import { useCreateInvoice } from "./queries";

export default function NewInvoicePage() {
  const { selectedBusiness } = useBusinessSelection();
  const businessId = selectedBusiness?.id;
  const walletsQuery = useWallets(businessId);
  const networkQuery = usePublicNetwork();
  const createInvoice = useCreateInvoice(businessId);
  const navigate = useNavigate();
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceFormSchema),
    defaultValues: {
      merchantWalletId: "",
      description: "",
      amountBaseUnits: "",
      customerName: "",
      customerEmail: "",
      expiresInDays: "",
    },
  });

  const canCreate = selectedBusiness ? BUSINESS_EDIT_ROLES.includes(selectedBusiness.role) : false;
  const activeWallets = (walletsQuery.data?.wallets ?? []).filter(
    (wallet) => wallet.status === "ACTIVE",
  );
  const tokenSymbol = networkQuery.data?.tokenSymbol ?? "token";
  const tokenDecimals = networkQuery.data?.tokenDecimals;

  async function onSubmit(values: InvoiceFormValues) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      const invoice = await createInvoice.mutateAsync(toInvoicePayload(values));
      notify("Invoice created.");
      navigate(`/app/invoices/${invoice.id}`);
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  if (!selectedBusiness) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Payments" title="New invoice" />
        <EmptyState
          icon={<InvoiceIcon className="size-5" />}
          title="Create a business first"
          description="Invoices belong to a business."
          action={
            <Link to="/app/business" className="text-sm font-medium text-accent hover:underline">
              Go to business profile
            </Link>
          }
        />
      </div>
    );
  }

  if (!canCreate) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Payments" title="New invoice" />
        <Alert tone="warning" title="Read-only access">
          Your role in {selectedBusiness.name} does not allow creating invoices. Ask an owner or
          administrator to issue one.
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Payments"
        title="New invoice"
        description={`Issue a fixed request to be paid in ${tokenSymbol} on chain ${networkQuery.data?.chainId ?? "…"}.`}
        actions={
          <Link
            to="/app/invoices"
            className="inline-flex h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-sunken"
          >
            Back to invoices
          </Link>
        }
      />

      {walletsQuery.isPending ? (
        <Card className="p-6">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="mt-3 h-24 w-full" />
        </Card>
      ) : walletsQuery.isError ? (
        <Alert tone="danger" title="Could not load wallets">
          {errorMessage(walletsQuery.error)}
        </Alert>
      ) : activeWallets.length === 0 ? (
        <EmptyState
          icon={<WalletIcon className="size-5" />}
          title="Link a wallet first"
          description="An invoice needs an active merchant wallet to receive payment."
          action={
            <Link to="/app/wallets" className="text-sm font-medium text-accent hover:underline">
              Go to wallets
            </Link>
          }
        />
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Card>
            <CardHeader
              title="Invoice details"
              description="Content is frozen and hashed when the invoice is created."
            />
            <CardBody className="space-y-5">
              {formError ? (
                <Alert tone="danger" title="Could not create invoice" correlationId={correlationId}>
                  {formError}
                </Alert>
              ) : null}

              <div className="space-y-1.5">
                <label htmlFor="merchantWalletId" className="block text-sm font-medium text-ink">
                  Receiving wallet
                </label>
                <select
                  id="merchantWalletId"
                  aria-invalid={errors.merchantWalletId ? true : undefined}
                  className="h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                  {...register("merchantWalletId")}
                >
                  <option value="">Select a wallet</option>
                  {activeWallets.map((wallet) => (
                    <option key={wallet.id} value={wallet.id}>
                      {wallet.addressChecksum}
                    </option>
                  ))}
                </select>
                {errors.merchantWalletId ? (
                  <p className="text-xs font-medium text-danger">
                    {errors.merchantWalletId.message}
                  </p>
                ) : null}
              </div>

              <Field
                label="Amount (base units)"
                inputMode="numeric"
                placeholder="125000000"
                hint={
                  tokenDecimals === undefined
                    ? "Enter a positive whole number in the token's smallest unit."
                    : `Enter a positive whole number in ${tokenSymbol}'s smallest unit (${tokenDecimals} decimals).`
                }
                error={errors.amountBaseUnits?.message}
                {...register("amountBaseUnits")}
              />

              <TextareaField
                label="Description"
                placeholder="Consulting services for November"
                error={errors.description?.message}
                {...register("description")}
              />

              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="Customer name (optional)"
                  error={errors.customerName?.message}
                  {...register("customerName")}
                />
                <Field
                  label="Customer email (optional)"
                  type="email"
                  error={errors.customerEmail?.message}
                  {...register("customerEmail")}
                />
              </div>

              <Field
                label="Expires in days (optional)"
                inputMode="numeric"
                placeholder="30"
                hint="Leave empty to use the server default. Must be 1–365 days."
                error={errors.expiresInDays?.message}
                {...register("expiresInDays")}
              />
            </CardBody>
            <CardFooter>
              <Link
                to="/app/invoices"
                className="inline-flex h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-sunken"
              >
                Cancel
              </Link>
              <Button type="submit" loading={isSubmitting}>
                Create invoice
              </Button>
            </CardFooter>
          </Card>
        </form>
      )}
    </div>
  );
}
