import { z } from "zod";

/**
 * Client-side form schema for the business profile.
 *
 * Optional fields are modelled as strings (what an `<input>` actually holds) so
 * the form type stays simple and `react-hook-form` needs no input/output
 * generics. The server schema is still authoritative; this only shapes the
 * payload and gives immediate feedback.
 */
const optionalUrl = z.union([z.literal(""), z.url("Enter a valid URL, including https://")]);
const optionalEmail = z.union([
  z.literal(""),
  z.email("Enter a valid contact email address").max(254, "Email must be 254 characters or fewer"),
]);

export const businessFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(120, "Business name must be 120 characters or fewer"),
  description: z.string().trim().max(1000, "Description must be 1000 characters or fewer"),
  website: optionalUrl,
  contactEmail: optionalEmail,
});

export type BusinessFormValues = z.infer<typeof businessFormSchema>;

export function toBusinessPayload(values: BusinessFormValues) {
  return {
    name: values.name,
    description: values.description === "" ? null : values.description,
    website: values.website === "" ? null : values.website,
    contactEmail: values.contactEmail === "" ? null : values.contactEmail,
  };
}
