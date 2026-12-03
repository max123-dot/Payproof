import type { Role } from "@payproof/shared";
import { prisma } from "../../database/prisma.js";
import { AppError } from "../../lib/errors.js";

export interface Membership {
  id: string;
  role: Role;
  businessId: string;
}

/**
 * Single reusable authorization helper (SECURITY.md §3.5).
 *
 * The membership is always resolved from the database for the business ID in
 * the request. Client-supplied roles or owner IDs are never consulted.
 */
export async function getMembership(
  userId: string,
  businessId: string,
): Promise<Membership | null> {
  return prisma.businessMember.findUnique({
    where: { userId_businessId: { userId, businessId } },
    select: { id: true, role: true, businessId: true },
  });
}

/**
 * Non-members receive 404, not 403, so a known ID does not confirm that a
 * business exists (SECURITY.md §3.3).
 */
export async function requireBusinessMembership(
  userId: string,
  businessId: string,
): Promise<Membership> {
  const membership = await getMembership(userId, businessId);
  if (!membership) throw AppError.notFound("Business not found.");
  return membership;
}

export function requireBusinessRole(membership: Membership, allowed: readonly Role[]): void {
  if (!allowed.includes(membership.role)) {
    throw AppError.forbidden("Your role does not permit this action.");
  }
}
