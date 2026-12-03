import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { z } from "zod";
import { changePasswordSchema, type SessionDto } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { NeutralBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardFooter, CardHeader } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { LockIcon } from "@/components/ui/icons";
import { useAuth } from "@/features/auth/AuthProvider";
import { changePasswordRequest } from "@/features/auth/api";
import { apiRequest } from "@/lib/api";
import { applyApiFieldErrors, correlationIdOf, errorMessage } from "@/lib/form-errors";
import { describeDevice, formatDateTime, formatRelative } from "@/lib/format";

const passwordFormSchema = changePasswordSchema
  .extend({ confirmPassword: z.string().min(1, "Confirm your new password") })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type PasswordFormValues = z.infer<typeof passwordFormSchema>;

function useSessions() {
  return useQuery({
    queryKey: ["auth", "sessions"],
    queryFn: async () => {
      const result = await apiRequest<SessionDto[]>("/auth/sessions?limit=100");
      return result.data;
    },
  });
}

export default function SecuritySettingsPage() {
  const { notify } = useToast();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessionsQuery = useSessions();

  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const revokeMutation = useMutation({
    mutationFn: (sessionId: string) =>
      apiRequest<{ message: string; currentRevoked: boolean }>(`/auth/sessions/${sessionId}`, {
        method: "DELETE",
      }),
    onSuccess: async ({ data }) => {
      if (data.currentRevoked) {
        setUser(null);
        queryClient.clear();
        navigate("/login", { replace: true });
        return;
      }
      notify("Session revoked.");
      await queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
    },
    onError: (error) => {
      notify(errorMessage(error), "danger");
    },
  });

  async function onSubmit(values: PasswordFormValues) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      const { data } = await changePasswordRequest({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset();
      notify(data.message);
      await queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Security"
        title="Security settings"
        description="Change your password and review every device with an active session."
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Card>
          <CardHeader
            title="Change password"
            description="Changing your password signs out every other device and issues you a fresh session."
          />
          <CardBody className="space-y-4">
            {formError ? (
              <Alert tone="danger" title="Could not change password" correlationId={correlationId}>
                {formError}
              </Alert>
            ) : null}

            <Field
              label="Current password"
              type="password"
              autoComplete="current-password"
              error={errors.currentPassword?.message}
              {...register("currentPassword")}
            />
            <Field
              label="New password"
              type="password"
              autoComplete="new-password"
              hint="At least 12 characters. Choose something you have not used here before."
              error={errors.newPassword?.message}
              {...register("newPassword")}
            />
            <Field
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              {...register("confirmPassword")}
            />
          </CardBody>
          <CardFooter>
            <Button type="submit" loading={isSubmitting}>
              Update password
            </Button>
          </CardFooter>
        </Card>
      </form>

      <Card>
        <CardHeader
          title="Active sessions"
          description="Sessions expire after 24 hours of inactivity and 7 days in total."
        />
        <CardBody className="p-0">
          {sessionsQuery.isPending ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : sessionsQuery.isError ? (
            <div className="p-5">
              <Alert tone="danger" title="Could not load sessions">
                {errorMessage(sessionsQuery.error)}
              </Alert>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {sessionsQuery.data.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                      {describeDevice(session.userAgent)}
                      {session.current ? <NeutralBadge>This device</NeutralBadge> : null}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {session.ip ?? "IP unavailable"} · last used{" "}
                      {formatRelative(session.lastUsedAt)} · expires{" "}
                      {formatDateTime(session.expiresAt)}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={revokeMutation.isPending && revokeMutation.variables === session.id}
                    disabled={revokeMutation.isPending}
                    onClick={() => revokeMutation.mutate(session.id)}
                  >
                    {session.current ? "Sign out" : "Revoke"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="How PayProof protects your account" />
        <CardBody>
          <ul className="space-y-3 text-sm text-ink-soft">
            <li className="flex gap-2.5">
              <LockIcon className="mt-0.5 size-4 flex-none text-accent" />
              Passwords are hashed with Argon2id. Session tokens are stored only as SHA-256 digests
              and never written to logs.
            </li>
            <li className="flex gap-2.5">
              <LockIcon className="mt-0.5 size-4 flex-none text-accent" />
              Cookies are HttpOnly and SameSite=Lax. Every state-changing request requires a signed
              CSRF token.
            </li>
            <li className="flex gap-2.5">
              <LockIcon className="mt-0.5 size-4 flex-none text-accent" />
              Repeated failed sign-ins are rate-limited per account and per IP address.
            </li>
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}
