import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { z } from "zod";
import { registerSchema } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { registerRequest } from "@/features/auth/api";
import { AuthShell } from "@/layouts/AuthLayout";
import { applyApiFieldErrors, correlationIdOf } from "@/lib/form-errors";

const registerFormSchema = registerSchema
  .extend({ confirmPassword: z.string().min(1, "Confirm your password") })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type RegisterFormValues = z.infer<typeof registerFormSchema>;

export default function RegisterPage() {
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);
  const [registered, setRegistered] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "" },
  });

  async function onSubmit(values: RegisterFormValues) {
    setFormError(null);
    setCorrelationId(undefined);
    const { confirmPassword: _confirmPassword, ...input } = values;
    try {
      const { data } = await registerRequest(input);
      setRegistered(data.message);
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  if (registered) {
    return (
      <AuthShell
        eyebrow="Registration received"
        title="Next step: sign in"
        description="Use the email and password for this account. If you already had a PayProof account, use its existing password or reset it."
        footer={
          <span className="space-x-2">
            <Link to="/login" className="font-medium text-accent hover:underline">
              Go to sign in
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/forgot-password" className="font-medium text-accent hover:underline">
              Reset password
            </Link>
          </span>
        }
      >
        <Alert tone="success" title="Registration received">
          {registered}
        </Alert>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Get started"
      title="Create your PayProof account"
      description="Set up the identity you will use to manage your business on PayProof."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError ? (
          <Alert tone="danger" title="Registration failed" correlationId={correlationId}>
            {formError}
          </Alert>
        ) : null}

        <Field
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="Ada Okafor"
          error={errors.fullName?.message}
          {...register("fullName")}
        />
        <Field
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          error={errors.email?.message}
          {...register("email")}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 12 characters"
          hint="Use at least 12 characters. Long passphrases are welcome."
          error={errors.password?.message}
          {...register("password")}
        />
        <Field
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          placeholder="Repeat your password"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Create account
        </Button>

        <p className="text-xs leading-relaxed text-muted">
          By creating an account you agree to the{" "}
          <Link to="/terms" className="underline hover:text-ink">
            terms
          </Link>{" "}
          and{" "}
          <Link to="/privacy" className="underline hover:text-ink">
            privacy policy
          </Link>
          .
        </p>
      </form>
    </AuthShell>
  );
}
