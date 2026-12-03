import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field, TextareaField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { applyApiFieldErrors, correlationIdOf } from "@/lib/form-errors";
import { businessFormSchema, toBusinessPayload, type BusinessFormValues } from "./form-schemas";
import { useCreateBusiness } from "./queries";

interface CreateBusinessFormProps {
  onCreated?: () => void;
}

export function CreateBusinessForm({ onCreated }: CreateBusinessFormProps) {
  const createBusiness = useCreateBusiness();
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<BusinessFormValues>({
    resolver: zodResolver(businessFormSchema),
    defaultValues: { name: "", description: "", website: "", contactEmail: "" },
  });

  async function onSubmit(values: BusinessFormValues) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      await createBusiness.mutateAsync(toBusinessPayload(values));
      notify("Business profile created.");
      onCreated?.();
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {formError ? (
        <Alert tone="danger" title="Could not create business" correlationId={correlationId}>
          {formError}
        </Alert>
      ) : null}

      <Field
        label="Business name"
        type="text"
        autoComplete="organization"
        placeholder="Northwind Studio Ltd."
        error={errors.name?.message}
        {...register("name")}
      />
      <TextareaField
        label="Description"
        placeholder="What the business does, in one or two sentences."
        hint="Optional. Shown on your business profile."
        error={errors.description?.message}
        {...register("description")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Website"
          type="url"
          inputMode="url"
          placeholder="https://example.com"
          hint="Optional. Include https://."
          error={errors.website?.message}
          {...register("website")}
        />
        <Field
          label="Contact email"
          type="email"
          placeholder="billing@example.com"
          hint="Optional. Used for invoice correspondence later."
          error={errors.contactEmail?.message}
          {...register("contactEmail")}
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={isSubmitting}>
          Create business profile
        </Button>
      </div>
    </form>
  );
}
