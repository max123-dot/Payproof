/**
 * Domain vocabulary shared by the API, the SPA and future integrations.
 * These values must stay in sync with the Prisma enums in
 * server/prisma/schema.prisma — the integration tests assert that contract.
 */
export const ROLES = ["OWNER", "ADMIN", "MEMBER"] as const;
export type Role = (typeof ROLES)[number];

export const VERIFICATION_STATUSES = [
  "NOT_STARTED",
  "PENDING",
  "VERIFIED",
  "REJECTED",
  "REQUIRES_REVIEW",
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  NOT_STARTED: "Not started",
  PENDING: "Pending review",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
  REQUIRES_REVIEW: "Requires review",
};

export const ACTIVITY_TYPES = [
  "USER_REGISTERED",
  "USER_LOGGED_IN",
  "USER_LOGIN_FAILED",
  "USER_LOGGED_OUT",
  "USER_PROFILE_UPDATED",
  "BUSINESS_CREATED",
  "BUSINESS_UPDATED",
  "PASSWORD_CHANGED",
  "PASSWORD_RESET_REQUESTED",
  "PASSWORD_RESET_COMPLETED",
  "SESSION_REVOKED",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  MEMBER: "Member",
};

/** Roles permitted to update the business profile. Mirrors SECURITY.md §3. */
export const BUSINESS_EDIT_ROLES: readonly Role[] = ["OWNER", "ADMIN"];
