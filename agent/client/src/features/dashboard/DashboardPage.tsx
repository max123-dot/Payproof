import { Link } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Progress } from "@/components/ui/Progress";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { VerificationBadge } from "@/components/ui/Badge";
import { ArrowRightIcon, BuildingIcon, PlusIcon, ShieldIcon } from "@/components/ui/icons";
import { useAuth } from "@/features/auth/AuthProvider";
import { useBusinessSelection } from "@/features/businesses/business-context";
import { CreateBusinessForm } from "@/features/businesses/CreateBusinessForm";
import { formatRelative, firstName } from "@/lib/format";
import { errorMessage } from "@/lib/form-errors";
import { useDashboard } from "./queries";

export default function DashboardPage() {
  const { user } = useAuth();
  const { selectedBusinessId } = useBusinessSelection();
  const dashboardQuery = useDashboard(selectedBusinessId);

  if (dashboardQuery.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Overview" title="Dashboard" />
        <div className="grid gap-4 sm:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    );
  }

  if (dashboardQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Overview" title="Dashboard" />
        <Alert tone="danger" title="Could not load your dashboard">
          {errorMessage(dashboardQuery.error)}
        </Alert>
      </div>
    );
  }

  const dashboard = dashboardQuery.data;
  const business = dashboard.business;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title={`Welcome back, ${firstName(dashboard.user.fullName || user?.fullName || "there")}`}
        description="Your business identity, verification state, and recent account activity — all read live from your account."
        actions={
          business ? (
            <Link
              to="/app/business"
              className="inline-flex h-11 items-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-sunken"
            >
              View business profile
              <ArrowRightIcon className="size-4" />
            </Link>
          ) : null
        }
      />

      {dashboard.securityNotices.length > 0 ? (
        <div className="space-y-2">
          {dashboard.securityNotices.map((notice) => (
            <Alert
              key={notice.id}
              tone={notice.severity === "warning" ? "warning" : "info"}
              title={notice.severity === "warning" ? "Action suggested" : "Good to know"}
            >
              {notice.message}
            </Alert>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Wallets"
          value={dashboard.stats.wallets}
          note={
            business ? `Active links for ${business.name}.` : "Create a business to link a wallet."
          }
        />
        <StatCard
          label="Invoices"
          value={dashboard.stats.invoices}
          note={business ? `Issued by ${business.name}.` : "Create a business to issue invoices."}
        />
        <StatCard
          label="Team members"
          value={dashboard.stats.members}
          note={business ? `In ${business.name}.` : "Create a business to add a team."}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <Card>
          <CardHeader
            title="Business profile"
            description="The identity your invoices will carry."
            action={
              business ? (
                <Link
                  to="/app/business/settings"
                  className="text-sm font-medium text-accent hover:underline"
                >
                  Edit
                </Link>
              ) : null
            }
          />
          <CardBody>
            {business ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold text-ink">{business.name}</p>
                    <p className="mt-0.5 font-mono text-xs text-muted">
                      payproof.app/{business.slug}
                    </p>
                  </div>
                  <VerificationBadge status={business.verificationStatus} />
                </div>

                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <Detail label="Website" value={business.website ?? "Not set"} />
                  <Detail label="Contact email" value={business.contactEmail ?? "Not set"} />
                  <Detail
                    label="Description"
                    value={business.description ?? "Not set"}
                    className="sm:col-span-2"
                  />
                </dl>

                <div>
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <p className="text-sm font-medium text-ink">Profile completion</p>
                    <p className="text-sm text-muted">
                      {dashboard.profileCompletion.completed}/{dashboard.profileCompletion.total}
                    </p>
                  </div>
                  <Progress
                    value={dashboard.profileCompletion.percent}
                    label="Business profile completion"
                  />
                  {dashboard.profileCompletion.missing.length > 0 ? (
                    <p className="mt-2 text-xs text-muted">
                      Missing: {dashboard.profileCompletion.missing.join(", ")}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-success">Every profile field is filled in.</p>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<BuildingIcon className="size-5" />}
                title="No business profile yet"
                description="Create your business to unlock verification, team members, and invoicing in later phases."
              />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recent activity"
            description="Security-relevant events on your account."
          />
          <CardBody>
            {dashboard.recentActivity.length > 0 ? (
              <ol className="proof-rail space-y-4">
                {dashboard.recentActivity.map((event) => (
                  <li key={event.id} className="flex gap-3">
                    <span className="proof-node">
                      <ShieldIcon className="size-3" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-ink">{event.summary}</p>
                      <p className="mt-0.5 text-xs text-muted">{formatRelative(event.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState
                icon={<ShieldIcon className="size-5" />}
                title="No activity recorded yet"
                description="Sign-ins, profile changes, and password updates appear here."
              />
            )}
          </CardBody>
        </Card>
      </div>

      {!business ? (
        <Card>
          <CardHeader
            title="Create your business profile"
            description="You are the owner of the first business you create."
            action={<PlusIcon className="size-4 text-muted" />}
          />
          <CardBody>
            <CreateBusinessForm />
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

function StatCard({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold tracking-[0.12em] text-muted uppercase">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </Card>
  );
}

function Detail({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-ink">{value}</dd>
    </div>
  );
}
