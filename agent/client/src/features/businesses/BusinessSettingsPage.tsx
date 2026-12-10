import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, Navigate } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardFooter, CardHeader } from "@/components/ui/Card";
import { Field, TextareaField } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { BUSINESS_EDIT_ROLES } from "@payproof/shared";
import { applyApiFieldErrors, correlationIdOf, errorMessage } from "@/lib/form-errors";
import { businessFormSchema, toBusinessPayload, type BusinessFormValues } from "./form-schemas";
import { useSelectedBusiness } from "./business-context";
import { useUpdateBusiness } from "./queries";

export default function BusinessSettingsPage() {
  const businessQuery = useSelectedBusiness();
  const business = businessQuery.data;
  const updateBusiness = useUpdateBusiness(business?.id);
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<BusinessFormValues>({
    resolver: zodResolver(businessFormSchema),
    defaultValues: { name: "", description: "", website: "", contactEmail: "" },
  });

  useEffect(() => {
    if (!business) return;
    reset({
      name: business.name,
      description: business.description ?? "",
      website: business.website ?? "",
      contactEmail: business.contactEmail ?? "",
    });
  }, [business, reset]);

  if (businessQuery.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Business" title="Business settings" />
        <Card className="p-6">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="mt-4 h-11 w-full" />
          <Skeleton className="mt-3 h-24 w-full" />
        </Card>
      </div>
    );
  }

  if (businessQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Business" title="Business settings" />
        <Alert tone="danger" title="Could not load your business">
          {errorMessage(businessQuery.error)}
        </Alert>
      </div>
    );
  }

  if (!business) {
    return <Navigate to="/app/business" replace />;
  }

  if (!BUSINESS_EDIT_ROLES.includes(business.role)) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Business" title="Business settings" />
        <Alert tone="warning" title="Read-only access">
          Your role in {business.name} does not allow editing the profile. Ask an owner or
          administrator to make changes.
        </Alert>
      </div>
    );
  }

  async function onSubmit(values: BusinessFormValues) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      await updateBusiness.mutateAsync(toBusinessPayload(values));
      notify("Business profile updated.");
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Business"
        title="Business settings"
        description="Changes are saved to your account and appear on the dashboard immediately."
        actions={
          <Link
            to="/app/business"
            className="inline-flex h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-sunken"
          >
            Back to profile
          </Link>
        }
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Card>
          <CardHeader
            title="Profile details"
            description="Leave a field empty to remove its value. Verification status is managed by PayProof."
          />
          <CardBody className="space-y-4">
            {formError ? (
              <Alert tone="danger" title="Could not save changes" correlationId={correlationId}>
                {formError}
              </Alert>
            ) : null}

            <Field
              label="Business name"
              type="text"
              autoComplete="organization"
              error={errors.name?.message}
              {...register("name")}
            />
            <TextareaField
              label="Description"
              hint="Up to 1000 characters."
              error={errors.description?.message}
              {...register("description")}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Website"
                type="url"
                inputMode="url"
                placeholder="https://example.com"
                error={errors.website?.message}
                {...register("website")}
              />
              <Field
                label="Contact email"
                type="email"
                placeholder="billing@example.com"
                error={errors.contactEmail?.message}
                {...register("contactEmail")}
              />
            </div>
          </CardBody>
          <CardFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                reset({
                  name: business.name,
                  description: business.description ?? "",
                  website: business.website ?? "",
                  contactEmail: business.contactEmail ?? "",
                });
                setFormError(null);
              }}
              disabled={!isDirty || isSubmitting}
            >
              Discard changes
            </Button>
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              Save changes
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}
