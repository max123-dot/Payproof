import type {
  ActivityDto,
  BusinessDto,
  BusinessMemberDto,
  SessionDto,
  UserDto,
} from "@payproof/shared";
import type { ActivityType, Role, VerificationStatus } from "../generated/prisma/enums.js";

/**
 * Explicit response mappers (SECURITY.md §6.5). Prisma records are never
 * serialized directly: `passwordHash`, `tokenHash`, and internal columns have
 * no path into a response.
 */
interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  createdAt: Date;
  updatedAt: Date;
}

interface BusinessRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  website: string | null;
  contactEmail: string | null;
  verificationStatus: VerificationStatus;
  createdAt: Date;
  updatedAt: Date;
}

interface MemberRecord {
  id: string;
  role: Role;
  createdAt: Date;
  user: { id: string; fullName: string; email: string };
}

interface SessionRecord {
  id: string;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  ip: string | null;
  userAgent: string | null;
}

interface ActivityRecord {
  id: string;
  type: ActivityType;
  summary: string;
  businessId: string | null;
  createdAt: Date;
}

export function toUserDto(user: UserRecord): UserDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function toBusinessDto(business: BusinessRecord, role: Role): BusinessDto {
  return {
    id: business.id,
    name: business.name,
    slug: business.slug,
    description: business.description,
    website: business.website,
    contactEmail: business.contactEmail,
    verificationStatus: business.verificationStatus,
    createdAt: business.createdAt.toISOString(),
    updatedAt: business.updatedAt.toISOString(),
    role,
  };
}

export function toBusinessMemberDto(member: MemberRecord): BusinessMemberDto {
  return {
    id: member.id,
    role: member.role,
    createdAt: member.createdAt.toISOString(),
    user: {
      id: member.user.id,
      fullName: member.user.fullName,
      email: member.user.email,
    },
  };
}

export function toSessionDto(session: SessionRecord, currentSessionId: string): SessionDto {
  return {
    id: session.id,
    createdAt: session.createdAt.toISOString(),
    lastUsedAt: session.lastUsedAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    ip: session.ip,
    userAgent: session.userAgent,
    current: session.id === currentSessionId,
  };
}

export function toActivityDto(activity: ActivityRecord): ActivityDto {
  return {
    id: activity.id,
    type: activity.type,
    summary: activity.summary,
    businessId: activity.businessId,
    createdAt: activity.createdAt.toISOString(),
  };
}
