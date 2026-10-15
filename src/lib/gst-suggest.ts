/**
 * Suggests a GST rate for a medicine from its HSN code. Deliberately conservative: it only
 * speaks up where the rule is clear, and it is a SUGGESTION the store owner confirms (their
 * CA has the final word) — never applied silently.
 *
 * Basis (checked against several 2026 guides; confirm against the official CBIC notification):
 * since 22 September 2025 medicines under HSN 3003/3004 — including Ayurvedic, Unani, Siddha
 * and homoeopathic ones — are taxed at 5% (previously 12%/5%). A notified list of lifesaving
 * drugs is nil-rated (0%), which can't be told apart by HSN alone, which is why a 0% on a
 * 3003/3004 item is "worth a look", not "wrong".
 */
export type GstSuggestion = { rate: 5; reason: "medicine_hsn" };

export const GST_RATES = [0, 5, 18] as const;
export type GstRate = (typeof GST_RATES)[number];

/** Digits only: HSN codes arrive as "3004 90 11", "3004.90", "30049011" or as numbers. */
export function normalizeHsn(hsn: string | null | undefined): string {
  return (hsn ?? "").replace(/\D/g, "");
}

export function suggestGstRate(hsn: string | null | undefined): GstSuggestion | null {
  const digits = normalizeHsn(hsn);
  if (digits.startsWith("3004") || digits.startsWith("3003")) return { rate: 5, reason: "medicine_hsn" };
  return null;
}
