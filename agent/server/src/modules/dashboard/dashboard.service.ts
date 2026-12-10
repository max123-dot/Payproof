import type { DashboardDto, ProfileCompletion, SecurityNotice } from "@payproof/shared";
import { prisma } from "../../database/prisma.js";
import { AppError } from "../../lib/errors.js";
import { toActivityDto, toBusinessDto, toUserDto } from "../../utils/mappers.js";

const PASSWORD_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
const RECENT_ACTIVITY_LIMIT = 8;

const businessSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  website: true,
  contactEmail: true,
  verificationStatus: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Every value in this response is read from PostgreSQL. When `businessId` is
 * supplied the caller must be a member of that business; the response is
 * scoped to it. Without one, the caller's oldest membership is used, matching
 * the Phase One single-business experience.
 */
export async function getDashboard(userId: string, businessId?: string): Promise<DashboardDto> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      createdAt: true,
      updatedAt: true,
      passwordChangedAt: true,
    },
  });
  if (!user) throw AppError.unauthenticated();

  const membership = await prisma.businessMember.findFirst({
    where: businessId ? { userId, businessId } : { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { role: true, business: { select: businessSelect } },
  });
  // Membership-first: never reveal whether a business the caller cannot see
  // exists. An unknown or foreign business is indistinguishable from missing.
  if (businessId && !membership) throw AppError.notFound("Business not found.");

  const business = membership ? toBusinessDto(membership.business, membership.role) : null;

  const scopedBusinessId = membership?.business.id ?? null;
  const [members, wallets, invoices, recentActivity, activeSessions] = await Promise.all([
    scopedBusinessId
      ? prisma.businessMember.count({ where: { businessId: scopedBusinessId } })
      : Promise.resolve(0),
    scopedBusinessId
      ? prisma.wallet.count({ where: { businessId: scopedBusinessId, revokedAt: null } })
      : Promise.resolve(0),
    scopedBusinessId
      ? prisma.invoice.count({ where: { businessId: scopedBusinessId } })
      : Promise.resolve(0),
    prisma.activityEvent.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: RECENT_ACTIVITY_LIMIT,
      select: {
        id: true,
        type: true,
        summary: true,
        businessId: true,
        createdAt: true,
      },
    }),
    prisma.session.count({ where: { userId, expiresAt: { gt: new Date() } } }),
  ]);

  return {
    user: toUserDto(user),
    business,
    stats: {
      wallets,
      invoices,
      members,
    },
    profileCompletion: computeProfileCompletion(business),
    recentActivity: recentActivity.map(toActivityDto),
    securityNotices: buildSecurityNotices(user.passwordChangedAt, business, activeSessions),
  };
}

function computeProfileCompletion(business: DashboardDto["business"]): ProfileCompletion {
  const fields = [
    { key: "name", present: Boolean(business?.name) },
    { key: "description", present: Boolean(business?.description) },
    { key: "website", present: Boolean(business?.website) },
    { key: "contactEmail", present: Boolean(business?.contactEmail) },
  ];
  const total = fields.length;
  const completed = fields.filter((field) => field.present).length;

  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
    missing: fields.filter((field) => !field.present).map((field) => field.key),
  };
}

function buildSecurityNotices(
  passwordChangedAt: Date,
  business: DashboardDto["business"],
  activeSessions: number,
): SecurityNotice[] {
  const notices: SecurityNotice[] = [];

  if (!business) {
    notices.push({
      id: "business-missing",
      severity: "info",
      message: "Create a business profile to start issuing invoices.",
    });
  } else if (business.verificationStatus === "NOT_STARTED") {
    notices.push({
      id: "verification-not-started",
      severity: "info",
      message: "Business verification has not been started yet.",
    });
  } else if (business.verificationStatus === "REJECTED") {
    notices.push({
      id: "verification-rejected",
      severity: "warning",
      message: "Business verification was rejected. Review your business details.",
    });
  }

  if (Date.now() - passwordChangedAt.getTime() > PASSWORD_MAX_AGE_MS) {
    notices.push({
      id: "password-age",
      severity: "warning",
      message: "Your password has not been changed in over 180 days.",
    });
  }

  if (activeSessions > 3) {
    notices.push({
      id: "many-sessions",
      severity: "info",
      message: `You are signed in on ${activeSessions} devices. Review your sessions if this is unexpected.`,
    });
  }

  return notices;
}
