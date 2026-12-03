import { randomBytes } from "node:crypto";

/**
 * URL-safe slug generation. Unicode is decomposed and stripped so that
 * "Café & Co." becomes "cafe-co", and the result is capped to keep indexes and
 * URLs predictable. Uniqueness is enforced by the database; callers retry with
 * a random suffix on collision.
 */
export function slugify(value: string): string {
  const base = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return base || "business";
}

export function slugSuffix(): string {
  return randomBytes(3).toString("hex");
}
