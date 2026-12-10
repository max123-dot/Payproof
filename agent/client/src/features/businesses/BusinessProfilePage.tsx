import { Link } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { RoleBadge, VerificationBadge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { BuildingIcon } from "@/components/ui/icons";
import { BUSINESS_EDIT_ROLES } from "@payproof/shared";
import { CreateBusinessForm } from "@/features/businesses/CreateBusinessForm";
import { formatDate } from "@/lib/format";
import { errorMessage } from "@/lib/form-errors";
import { useSelectedBusiness } from "./business-context";

export default function BusinessProfilePage() {
  const businessQuery = useSelectedBusiness();

  if (businessQuery.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Business" title="Business profile" />
        <Card className="p-6">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-4 h-4 w-full max-w-md" />
          <Skeleton className="mt-2 h-4 w-full max-w-sm" />
        </Card>
      </div>
    );
  }

  if (businessQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Business" title="Business profile" />
        <Alert tone="danger" title="Could not load your business">
          {errorMessage(businessQuery.error)}
        </Alert>
      </div>
    );
  }

  const business = businessQuery.data;

  if (!business) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Business"
          title="Business profile"
          description="A business profile is the identity your invoices and team hang from."
        />
        <Card>
          <CardHeader title="Create your business profile" />
          <CardBody>
            <CreateBusinessForm />
          </CardBody>
        </Card>
      </div>
    );
  }

  const canEdit = BUSINESS_EDIT_ROLES.includes(business.role);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Business"
        title={business.name}
        description="This is the identity attached to everything your business issues."
        actions={
          canEdit ? (
            <Link
              to="/app/business/settings"
              className="inline-flex h-11 items-center rounded-md bg-ink px-4 text-sm font-medium text-white hover:bg-ink-soft"
            >
              Edit profile
            </Link>
          ) : null
        }
      />

      <Card>
        <CardHeader
          title="Profile"
          description="Public-facing details used on invoices and verification records."
          action={
            <div className="flex items-center gap-2">
              <RoleBadge role={business.role} />
              <VerificationBadge status={business.verificationStatus} />
            </div>
          }
        />
        <CardBody>
          <dl className="grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted">Business name</dt>
              <dd className="mt-1 text-ink">{business.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">Slug</dt>
              <dd className="mt-1 font-mono text-sm text-ink">{business.slug}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">Website</dt>
              <dd className="mt-1 break-words text-ink">
                {business.website ? (
                  <a
                    href={business.website}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-accent hover:underline"
                  >
                    {business.website}
                  </a>
                ) : (
                  <span className="text-muted">Not set</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">Contact email</dt>
              <dd className="mt-1 break-words text-ink">
                {business.contactEmail ?? <span className="text-muted">Not set</span>}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-muted">Description</dt>
              <dd className="mt-1 whitespace-pre-line text-ink">
                {business.description ?? <span className="text-muted">Not set</span>}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">Created</dt>
              <dd className="mt-1 text-ink">{formatDate(business.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">Last updated</dt>
              <dd className="mt-1 text-ink">{formatDate(business.updatedAt)}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Team"
          description="People who can access this business."
          action={
            <Link
              to="/app/business/team"
              className="text-sm font-medium text-accent hover:underline"
            >
              View team
            </Link>
          }
        />
        <CardBody>
          <EmptyState
            icon={<BuildingIcon className="size-5" />}
            title="Invitations arrive in Phase Two"
            description="You can already review everyone with access to this business on the team page."
          />
        </CardBody>
      </Card>
    </div>
  );
}
