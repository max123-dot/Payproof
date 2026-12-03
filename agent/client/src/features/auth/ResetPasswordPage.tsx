import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router";
import { z } from "zod";
import { resetPasswordSchema } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { resetPasswordRequest } from "@/features/auth/api";
import { AuthShell } from "@/layouts/AuthLayout";
import { applyApiFieldErrors, correlationIdOf } from "@/lib/form-errors";

const resetFormSchema = resetPasswordSchema
  .extend({ confirmPassword: z.string().min(1, "Confirm your new password") })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type ResetFormValues = z.infer<typeof resetFormSchema>;

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(resetFormSchema),
    defaultValues: { token, password: "", confirmPassword: "" },
  });

  async function onSubmit(values: ResetFormValues) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      const { data } = await resetPasswordRequest({
        token: values.token,
        password: values.password,
      });
      setSuccessMessage(data.message);
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  if (!token) {
    return (
      <AuthShell
        eyebrow="Account recovery"
        title="This reset link is incomplete"
        description="The link is missing its reset token. Request a new email to continue."
        footer={
          <Link to="/login" className="font-medium text-accent hover:underline">
            Back to sign in
          </Link>
        }
      >
        <Alert tone="danger" title="Missing token">
          Open the most recent reset email and use the full link, or{" "}
          <Link to="/forgot-password" className="font-medium underline">
            request a new one
          </Link>
          .
        </Alert>
      </AuthShell>
    );
  }

  if (successMessage) {
    return (
      <AuthShell
        eyebrow="Password updated"
        title="You can sign in now"
        description="All existing sessions were signed out when your password changed."
        footer={
          <Link to="/login" className="font-medium text-accent hover:underline">
            Go to sign in
          </Link>
        }
      >
        <Alert tone="success" title="Reset complete">
          {successMessage}
        </Alert>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Choose a new password"
      description="Reset links are single-use and expire 60 minutes after they are requested."
      footer={
        <Link to="/login" className="font-medium text-accent hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError ? (
          <Alert tone="danger" title="Reset failed" correlationId={correlationId}>
            {formError}
          </Alert>
        ) : null}

        <input type="hidden" {...register("token")} />

        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 12 characters"
          hint="Use at least 12 characters. Long passphrases are welcome."
          error={errors.password?.message}
          {...register("password")}
        />
        <Field
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          placeholder="Repeat your new password"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Update password
        </Button>
      </form>
    </AuthShell>
  );
}
