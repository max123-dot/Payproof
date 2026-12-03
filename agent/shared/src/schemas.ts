import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email must be 254 characters or fewer")
  .email("Enter a valid email address");

const password = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .max(128, "Password must be 128 characters or fewer");

const fullName = z
  .string()
  .trim()
  .min(2, "Full name must be at least 2 characters")
  .max(120, "Full name must be 120 characters or fewer");

export const registerSchema = z.strictObject({
  email,
  password,
  fullName,
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, "Password is required").max(128),
});

export const forgotPasswordSchema = z.strictObject({ email });

export const resetPasswordSchema = z.strictObject({
  token: z.string().min(32, "Reset token is invalid").max(256),
  password,
});

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, "Current password is required").max(128),
  newPassword: password,
});

export const updateUserSchema = z.strictObject({
  fullName,
});

const businessName = z
  .string()
  .trim()
  .min(2, "Business name must be at least 2 characters")
  .max(120, "Business name must be 120 characters or fewer");

const description = z.string().trim().max(1000, "Description must be 1000 characters or fewer");
const website = z
  .string()
  .trim()
  .max(255, "Website must be 255 characters or fewer")
  .url("Enter a valid URL");
const contactEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Contact email must be 254 characters or fewer")
  .email("Enter a valid contact email");

/**
 * Optional form fields arrive as empty strings from an untouched input. An
 * empty string means "clear this field", so it is normalized to `null` rather
 * than being rejected as an invalid URL/email or silently ignored.
 */
const emptyToNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? null : value), schema.nullable().optional());

export const createBusinessSchema = z.strictObject({
  name: businessName,
  description: emptyToNull(description),
  website: emptyToNull(website),
  contactEmail: emptyToNull(contactEmail),
});

export const updateBusinessSchema = z
  .strictObject({
    name: businessName.optional(),
    description: emptyToNull(description),
    website: emptyToNull(website),
    contactEmail: emptyToNull(contactEmail),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update",
  });

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const idParamSchema = z.object({ id: z.uuid("Invalid identifier") });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;
export type PaginationInput = z.infer<typeof paginationSchema>;
