import type { ActivityType, Role, VerificationStatus } from "./constants.js";

/**
 * Wire-format DTOs. Dates are ISO-8601 strings. The server maps Prisma records
 * through explicit mappers — these shapes are the only fields that ever leave
 * the API.
 */
export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  website: string | null;
  contactEmail: string | null;
  verificationStatus: VerificationStatus;
  createdAt: string;
  updatedAt: string;
  /** Caller's role in this business. */
  role: Role;
}

export interface BusinessMemberDto {
  id: string;
  role: Role;
  createdAt: string;
  user: {
    id: string;
    fullName: string;
    email: string;
  };
}

export interface SessionDto {
  id: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

export interface ActivityDto {
  id: string;
  type: ActivityType;
  summary: string;
  businessId: string | null;
  createdAt: string;
}

export interface ProfileCompletion {
  completed: number;
  total: number;
  percent: number;
  missing: string[];
}

export interface SecurityNotice {
  id: string;
  severity: "info" | "warning";
  message: string;
}

export interface DashboardDto {
  user: UserDto;
  business: BusinessDto | null;
  stats: {
    /** Wallet registration ships in Phase Two; the value is a real count of zero. */
    wallets: number;
    /** Invoicing ships in Phase Two; the value is a real count of zero. */
    invoices: number;
    members: number;
  };
  profileCompletion: ProfileCompletion;
  recentActivity: ActivityDto[];
  securityNotices: SecurityNotice[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  data: T;
}

export interface PaginatedSuccess<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ApiFieldError {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    correlationId?: string;
    details?: ApiFieldError[];
  };
}

export interface CsrfResponse {
  csrfToken: string;
}

export interface MessageResponse {
  message: string;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  timestamp: string;
  uptimeSeconds: number;
  database: "up" | "down";
}
