import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { updateUserSchema } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardFooter, CardHeader } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/features/auth/AuthProvider";
import { updateProfileRequest } from "@/features/auth/api";
import { applyApiFieldErrors, correlationIdOf } from "@/lib/form-errors";
import { formatDate } from "@/lib/format";

const accountFormSchema = z.object({ fullName: updateUserSchema.shape.fullName });
type AccountFormValues = z.infer<typeof accountFormSchema>;

export default function AccountSettingsPage() {
  const { user, setUser } = useAuth();
  const { notify } = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | undefined>(undefined);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<AccountFormValues>({
    resolver: zodResolver(accountFormSchema),
    defaultValues: { fullName: "" },
  });

  useEffect(() => {
    if (user) reset({ fullName: user.fullName });
  }, [user, reset]);

  if (!user) return null;

  async function onSubmit(values: AccountFormValues) {
    setFormError(null);
    setCorrelationId(undefined);
    try {
      const { data } = await updateProfileRequest(values);
      setUser(data.user);
      reset({ fullName: data.user.fullName });
      notify("Profile updated.");
    } catch (error) {
      const message = applyApiFieldErrors(error, setError);
      if (message) setFormError(message);
      setCorrelationId(correlationIdOf(error));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Account settings"
        description="Your personal identity on PayProof. Email changes are not available in Phase One."
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <Card>
          <CardHeader
            title="Profile"
            description="Shown to teammates and on your account activity."
          />
          <CardBody className="space-y-4">
            {formError ? (
              <Alert tone="danger" title="Could not save changes" correlationId={correlationId}>
                {formError}
              </Alert>
            ) : null}

            <Field
              label="Full name"
              type="text"
              autoComplete="name"
              error={errors.fullName?.message}
              {...register("fullName")}
            />
            <Field
              label="Email address"
              type="email"
              value={user.email}
              readOnly
              disabled
              hint="Email addresses are immutable in Phase One. Contact support if it is wrong."
            />
          </CardBody>
          <CardFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                reset({ fullName: user.fullName });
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

      <Card>
        <CardHeader title="Account details" />
        <CardBody>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted">Account created</dt>
              <dd className="mt-1 text-ink">{formatDate(user.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">Last updated</dt>
              <dd className="mt-1 text-ink">{formatDate(user.updatedAt)}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-muted">Account ID</dt>
              <dd className="mt-1 font-mono text-xs break-all text-ink">{user.id}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>
    </div>
  );
}
