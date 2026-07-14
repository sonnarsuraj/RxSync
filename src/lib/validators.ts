import { z } from "zod";

const KNOWN_FIELD_ERROR_CODES = [
  "invalidPhone",
  "invalidGstin",
  "expiredBatch",
  "passwordTooShort",
  "passwordsDoNotMatch",
];

/**
 * Picks out one of our own refine() messages (invalidPhone, invalidGstin)
 * from a failed safeParse, falling back to a generic code. Lets the UI show
 * "That doesn't look like a phone number" instead of a one-size-fits-all
 * "check the form" message.
 */
export function firstZodErrorCode(error: z.ZodError): string {
  const issue = error.issues.find((i) => KNOWN_FIELD_ERROR_CODES.includes(i.message));
  return issue?.message ?? "invalidInput";
}

/**
 * Indian mobile numbers: 10 digits, first digit 6-9. Strips spaces/dashes
 * before checking so "98765 43210" and "9876-543-210" both work — people
 * paste numbers in whatever format their contacts app used.
 */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => v === "" || /^[6-9]\d{9}$/.test(v), {
    message: "invalidPhone",
  })
  .optional();

/**
 * GSTIN: 15 characters — 2-digit state code, 10-character PAN, 1-digit
 * entity number, literal "Z", 1 checksum character. Case-insensitive on
 * input (auto-uppercased) since people often type it lowercase.
 */
export const gstinSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine(
    (v) => v === "" || /^\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z\d]Z[A-Z\d]$/.test(v),
    { message: "invalidGstin" },
  )
  .optional();
