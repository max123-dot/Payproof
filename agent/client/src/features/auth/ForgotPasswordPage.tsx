import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { forgotPasswordRequest } from "@/features/auth/api";
import { AuthShell } from "@/layouts/AuthLayout";
import { applyApiFieldErrors, correlationIdOf } from "@/lib/form-errors";

export default function ForgotPasswordPage() {
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      const { data } = await forgotPasswordRequest(values);
      setSentMessage(data.message);
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  if (sentMessage) {
    return (
      <AuthShell
        eyebrow="Check your inbox"
        title="Password reset requested"
        description="For your security, the response is the same whether or not an account exists."
        footer={
          <Link to="/login" className="font-medium text-accent hover:underline">
            Back to sign in
          </Link>
        }
      >
        <Alert tone="success" title="If that account exists">
          {sentMessage}
        </Alert>
        <p className="mt-4 text-sm text-muted">
          In local development, reset emails are written to{" "}
          <code className="rounded bg-surface-sunken px-1 py-0.5 font-mono text-xs">
            .local/mail-outbox
          </code>
          . No reset token is ever written to the application log.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Reset your password"
      description="Enter the email address for your account and we will send a single-use reset link."
      footer={
        <Link to="/login" className="font-medium text-accent hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError ? (
          <Alert tone="danger" title="Request failed" correlationId={correlationId}>
            {formError}
          </Alert>
        ) : null}

        <Field
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          error={errors.email?.message}
          {...register("email")}
        />

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Send reset link
        </Button>
      </form>
    </AuthShell>
  );
}
