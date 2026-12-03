import type { UpdateUserInput, UserDto } from "@payproof/shared";
import { prisma } from "../../database/prisma.js";
import { authenticatedUserSelect } from "../../middleware/authenticate.js";
import { toUserDto } from "../../utils/mappers.js";
import { recordActivity } from "../activity/activity.service.js";
import type { RequestMeta } from "../auth/auth.service.js";

export async function updateProfile(
  userId: string,
  input: UpdateUserInput,
  meta: RequestMeta,
): Promise<UserDto> {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { fullName: input.fullName },
    select: authenticatedUserSelect,
  });

  await recordActivity({
    userId,
    type: "USER_PROFILE_UPDATED",
    summary: "Profile updated",
    ip: meta.ip,
  });

  return toUserDto(user);
}
