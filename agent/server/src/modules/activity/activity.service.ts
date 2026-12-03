import { prisma } from "../../database/prisma.js";
import type { ActivityType } from "../../generated/prisma/enums.js";
import { logger } from "../../lib/logger.js";

export interface ActivityInput {
  userId: string;
  businessId?: string | null;
  type: ActivityType;
  summary: string;
  ip?: string | null;
}

/**
 * Security-relevant event trail (SECURITY.md §6.3). A failure to write the
 * trail must not fail the user's request, but it is logged at error level
 * rather than swallowed.
 */
export async function recordActivity(input: ActivityInput): Promise<void> {
  try {
    await prisma.activityEvent.create({
      data: {
        userId: input.userId,
        businessId: input.businessId ?? null,
        type: input.type,
        summary: input.summary,
        ip: input.ip ?? null,
      },
    });
  } catch (error) {
    logger.error(
      { err: error, activityType: input.type, userId: input.userId },
      "Failed to record activity event",
    );
  }
}
