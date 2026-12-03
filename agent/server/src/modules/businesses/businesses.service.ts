import type {
  BusinessDto,
  BusinessMemberDto,
  CreateBusinessInput,
  UpdateBusinessInput,
} from "@payproof/shared";
import { BUSINESS_EDIT_ROLES } from "@payproof/shared";
import { prisma } from "../../database/prisma.js";
import { AppError, isPrismaUniqueViolation } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { slugSuffix, slugify } from "../../lib/slug.js";
import { toBusinessDto, toBusinessMemberDto } from "../../utils/mappers.js";
import { recordActivity } from "../activity/activity.service.js";
import type { RequestMeta } from "../auth/auth.service.js";
import { requireBusinessMembership, requireBusinessRole } from "./businesses.authorization.js";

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

export async function createBusiness(
  userId: string,
  input: CreateBusinessInput,
  meta: RequestMeta,
): Promise<BusinessDto> {
  const baseSlug = slugify(input.name);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const slug = attempt === 0 ? baseSlug : `${baseSlug}-${slugSuffix()}`;
    try {
      // Business + owner membership must be atomic (SECURITY.md §7).
      const business = await prisma.$transaction(async (tx) => {
        const created = await tx.business.create({
          data: {
            name: input.name,
            slug,
            description: input.description || null,
            website: input.website || null,
            contactEmail: input.contactEmail || null,
          },
          select: businessSelect,
        });
        await tx.businessMember.create({
          data: { userId, businessId: created.id, role: "OWNER" },
        });
        return created;
      });

      await recordActivity({
        userId,
        businessId: business.id,
        type: "BUSINESS_CREATED",
        summary: `Business “${business.name}” created`,
        ip: meta.ip,
      });

      return toBusinessDto(business, "OWNER");
    } catch (error) {
      if (isPrismaUniqueViolation(error) && attempt < 3) {
        logger.info({ attempt }, "Business slug collision, retrying with a suffix");
        continue;
      }
      throw error;
    }
  }

  // Unreachable in practice: four independent 24-bit suffixes colliding is not
  // a realistic outcome, but fail explicitly rather than returning undefined.
  throw new AppError(500, "INTERNAL_ERROR", "Could not allocate a unique business slug.");
}

export async function listBusinesses(
  userId: string,
  page: number,
  limit: number,
): Promise<{ businesses: BusinessDto[]; total: number }> {
  const where = { userId };
  const [rows, total] = await Promise.all([
    prisma.businessMember.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: { role: true, business: { select: businessSelect } },
    }),
    prisma.businessMember.count({ where }),
  ]);

  return {
    businesses: rows.map((row) => toBusinessDto(row.business, row.role)),
    total,
  };
}

export async function getBusiness(userId: string, businessId: string): Promise<BusinessDto> {
  const membership = await requireBusinessMembership(userId, businessId);
  const business = await prisma.business.findUnique({
    where: { id: membership.businessId },
    select: businessSelect,
  });
  if (!business) throw AppError.notFound("Business not found.");
  return toBusinessDto(business, membership.role);
}

export async function updateBusiness(
  userId: string,
  businessId: string,
  input: UpdateBusinessInput,
  meta: RequestMeta,
): Promise<BusinessDto> {
  const membership = await requireBusinessMembership(userId, businessId);
  requireBusinessRole(membership, BUSINESS_EDIT_ROLES);

  // Explicit field picking — never pass the validated object to Prisma
  // (SECURITY.md §4.3). `verificationStatus` is not client-writable.
  const data: {
    name?: string;
    description?: string | null;
    website?: string | null;
    contactEmail?: string | null;
  } = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description || null;
  if (input.website !== undefined) data.website = input.website || null;
  if (input.contactEmail !== undefined) data.contactEmail = input.contactEmail || null;

  const business = await prisma.business.update({
    where: { id: businessId },
    data,
    select: businessSelect,
  });

  await recordActivity({
    userId,
    businessId,
    type: "BUSINESS_UPDATED",
    summary: `Business “${business.name}” updated`,
    ip: meta.ip,
  });

  return toBusinessDto(business, membership.role);
}

export async function listBusinessMembers(
  userId: string,
  businessId: string,
  page: number,
  limit: number,
): Promise<{ members: BusinessMemberDto[]; total: number }> {
  await requireBusinessMembership(userId, businessId);

  const where = { businessId };
  const [rows, total] = await Promise.all([
    prisma.businessMember.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        role: true,
        createdAt: true,
        user: { select: { id: true, fullName: true, email: true } },
      },
    }),
    prisma.businessMember.count({ where }),
  ]);

  return { members: rows.map(toBusinessMemberDto), total };
}
