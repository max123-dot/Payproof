import { Router, type Request } from "express";
import { updateUserSchema, type UpdateUserInput } from "@payproof/shared";
import { authenticate, requireAuth } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { toUserDto } from "../../utils/mappers.js";
import { updateProfile } from "./users.service.js";

export const usersRouter = Router();

function meta(req: Request) {
  return { ip: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

usersRouter.get("/users/me", authenticate, (req, res) => {
  const { user } = requireAuth(req);
  res.setHeader("Cache-Control", "no-store");
  res.json({ data: { user: toUserDto(user) } });
});

usersRouter.patch(
  "/users/me",
  authenticate,
  validateRequest({ body: updateUserSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const updated = await updateProfile(user.id, req.validated.body as UpdateUserInput, meta(req));
    res.json({ data: { user: updated } });
  },
);
