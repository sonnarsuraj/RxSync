import { z } from "zod";

/**
 * Shared with the single-add form (medicine-form-dialog.tsx) and the bulk
 * Excel/CSV importer — both must accept exactly the same input shape so a
 * row that would fail in the form also fails (with the same reason) on import.
 *
 * Numeric upper bounds match the DB columns' actual range (selling_price is
 * `numeric(10,2)`, the integer fields are Postgres `integer`/int4) so a
 * garbage cell (a stray "Infinity", a misaligned column, a formula gone wrong)
 * fails validation cleanly here instead of throwing a numeric-overflow error
 * on insert — which, for the bulk importer, would fail the *entire batch*,
 * not just the one bad row. String fields get a generous but finite max
 * length for the same reason (Excel allows ~32k chars in a single cell).
 */
export const medicineSchema = z.object({
  name: z.string().trim().min(1).max(300),
  genericName: z.string().trim().max(300).optional(),
  company: z.string().trim().max(200).optional(),
  category: z.string().trim().max(100).optional(),
  hsnCode: z.string().trim().max(20).optional(),
  // Only three GST slabs are valid for medical products in India — locked to a
  // <Select> on the single-add form, but the bulk importer has no such UI guard,
  // so without this refine here too, a real-world data-quality typo in an Excel
  // "GST" column (12, 18.5, 28 — genuinely common) would silently pass through
  // (previously only bounded 0-100) and land in the live catalog with a wrong
  // tax rate. Matches GST_SLABS in medicine-form-dialog.tsx.
  gstPercent: z.coerce.number().refine((v) => [0, 5, 18].includes(v), {
    message: "invalidGstPercent",
  }),
  packSize: z.coerce.number().int().min(1).max(100000),
  unitLabel: z.string().trim().min(1).max(50),
  secondaryPackSize: z.coerce.number().int().min(1).max(100000).optional(),
  secondaryUnitLabel: z.string().trim().max(50).optional(),
  sellingPrice: z.coerce.number().finite().min(0).max(99999999.99),
  barcode: z.string().trim().max(64).optional(),
  rackLocation: z.string().trim().max(40).optional(),
  reorderLevel: z.coerce.number().int().min(0).max(1000000),
  prescriptionRequired: z.coerce.boolean(),
});

export type MedicineInput = z.infer<typeof medicineSchema>;

const KNOWN_FIELD_ERROR_CODES = [
  "phoneRequired",
  "invalidPhone",
  "invalidGstin",
  "invalidGstPercent",
  "expiredBatch",
  "passwordTooShort",
  "passwordWeak",
  "passwordsDoNotMatch",
];

/**
 * Enforces strong password rules:
 * - Minimum 8 characters, maximum 72 characters
 * - Must contain at least one uppercase letter ([A-Z])
 * - Must contain at least one lowercase letter ([a-z])
 * - Must contain at least one number ([0-9]) or special character
 */
export const strongPasswordSchema = z
  .string()
  .min(8, "passwordTooShort")
  .max(72)
  .refine((v) => /[A-Z]/.test(v) && /[a-z]/.test(v) && /[\d\W]/.test(v), {
    message: "passwordWeak",
  });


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

// Indian mobile numbers: 10 digits, first digit 6-9. Single source of truth —
// also used directly by signup-form.tsx/onboarding-form.tsx for live
// as-you-type validation feedback, instead of each re-declaring its own
// copy of this pattern.
export const PHONE_REGEX = /^[6-9]\d{9}$/;

/**
 * Indian mobile numbers: 10 digits, first digit 6-9. Strips spaces/dashes
 * before checking so "98765 43210" and "9876-543-210" both work — people
 * paste numbers in whatever format their contacts app used.
 */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => v === "" || PHONE_REGEX.test(v), {
    message: "invalidPhone",
  })
  .optional();

/**
 * The owner's own mobile number at signup / first-time setup: required, so support can reach a store that gets stuck
 * (WhatsApp check-ins use it). Same format as phoneSchema; "missing" and "wrong" are separate codes so the form can say
 * which. Customer, supplier and settings forms keep using the optional phoneSchema above.
 */
export const requiredPhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => v !== "", { message: "phoneRequired" })
  .refine((v) => v === "" || PHONE_REGEX.test(v), { message: "invalidPhone" });

/**
 * Official Indian GSTIN Validation:
 * - 15 characters long
 * - Positions 1-2: Valid State/UT Code (01-38, 97, 99)
 * - Positions 3-12: Valid 10-char PAN ([A-Z]{5}\d{4}[A-Z])
 * - Position 13: Entity registration number ([1-9A-Z])
 * - Position 14: Default character 'Z'
 * - Position 15: Official Luhn Modulo 36 Checksum Character
 */
export function isValidGSTIN(value?: string | null): boolean {
  if (!value) return true;
  const clean = value.trim().toUpperCase();
  if (clean === "") return true;

  // 1. Structural & State Code Check (01-38, 97, 99)
  const pattern = /^(0[1-9]|[1-3][0-8]|97|99)[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
  if (!pattern.test(clean)) return false;

  // 2. Official Indian GSTIN Checksum Validation (Luhn Modulo 36)
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;

  for (let i = 0; i < 14; i++) {
    const codePoint = chars.indexOf(clean[i]);
    if (codePoint === -1) return false;

    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;

    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }

  const checksumIndex = (36 - (sum % 36)) % 36;
  return clean[14] === chars[checksumIndex];
}

export const gstinSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => isValidGSTIN(v), {
    message: "invalidGstin",
  })
  .optional();

export const EXPENSE_CATEGORIES = [
  "rent",
  "salary",
  "electricity",
  "tea_refreshment",
  "freight",
  "packaging",
  "maintenance",
  "tax",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const expenseSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.coerce.number().positive(),
  paymentMode: z.enum(["cash", "upi", "card", "credit"]).default("cash"),
  expenseDate: z.string().min(1),
  note: z.string().trim().max(500).optional(),
});

export type ExpenseInput = z.infer<typeof expenseSchema>;

