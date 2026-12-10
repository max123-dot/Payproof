import { Alert } from "@/components/ui/Alert";
import { RoleBadge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { UsersIcon } from "@/components/ui/icons";
import { useAuth } from "@/features/auth/AuthProvider";
import { formatDate, initials } from "@/lib/format";
import { errorMessage } from "@/lib/form-errors";
import { useSelectedBusiness } from "./business-context";
import { useBusinessMembers } from "./queries";

export default function TeamPage() {
  const { user } = useAuth();
  const businessQuery = useSelectedBusiness();
  const membersQuery = useBusinessMembers(businessQuery.data?.id);

  if (businessQuery.isPending) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Business" title="Team" />
        <Card className="p-6">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="mt-3 h-14 w-full" />
        </Card>
      </div>
    );
  }

  if (businessQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Business" title="Team" />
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
          title="Team"
          description="Create a business profile before adding team members."
        />
        <EmptyState
          icon={<UsersIcon className="size-5" />}
          title="No business profile yet"
          description="Team members belong to a business. Create one from the business page first."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Business"
        title="Team"
        description={`Everyone with access to ${business.name}. Roles decide who can edit the profile.`}
      />

      <Card>
        <CardHeader
          title="Members"
          description={
            membersQuery.data ? `${membersQuery.data.meta.total} member(s)` : "Loading members…"
          }
        />
        <CardBody className="p-0">
          {membersQuery.isPending ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : membersQuery.isError ? (
            <div className="p-5">
              <Alert tone="danger" title="Could not load team members">
                {errorMessage(membersQuery.error)}
              </Alert>
            </div>
          ) : membersQuery.data.members.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<UsersIcon className="size-5" />}
                title="No members"
                description="This business has no members recorded."
              />
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {membersQuery.data.members.map((member) => (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-10 flex-none items-center justify-center rounded-full bg-ink text-xs font-semibold text-white"
                    >
                      {initials(member.user.fullName)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {member.user.fullName}
                        {member.user.id === user?.id ? (
                          <span className="ml-2 text-xs font-normal text-muted">You</span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-muted">{member.user.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted">
                      Joined {formatDate(member.createdAt)}
                    </span>
                    <RoleBadge role={member.role} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Alert tone="info" title="Invitations are Phase Two">
        Sending invitations and changing roles is deliberately out of scope for Phase One. This page
        is a read-only view of the membership records the API already enforces.
      </Alert>
    </div>
  );
}
