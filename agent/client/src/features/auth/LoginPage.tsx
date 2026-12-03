import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation } from "react-router";
import { loginSchema, type LoginInput } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { useAuth } from "@/features/auth/AuthProvider";
import { loginRequest } from "@/features/auth/api";
import { AuthShell } from "@/layouts/AuthLayout";
import { applyApiFieldErrors, correlationIdOf } from "@/lib/form-errors";

export default function LoginPage() {
  const { status, setUser } = useAuth();
  const queryClient = useQueryClient();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const from = (location.state as { from?: string } | null)?.from ?? "/app";

  if (status === "authenticated") {
    return <Navigate to={from} replace />;
  }

  async function onSubmit(values: LoginInput) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      const { data } = await loginRequest(values);
      await queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== "auth",
      });
      setUser(data.user);
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Sign in to PayProof"
      description="Access your business profile, verification status, and team."
      footer={
        <>
          New to PayProof?{" "}
          <Link to="/register" className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {formError ? (
          <Alert tone="danger" title="Sign-in failed" correlationId={correlationId}>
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
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Your password"
          error={errors.password?.message}
          {...register("password")}
        />

        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="rounded-sm text-sm font-medium text-accent hover:underline"
          >
            Forgot your password?
          </Link>
        </div>

        <Button type="submit" className="w-full" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}
