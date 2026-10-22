// Alert text for a customer's health profile. Pure so billing can show it at the counter ("Allergic to: ..."), and so
// the customer page and the billing screen say the same thing. Labels are passed in (translated by the caller).

export type AlertSource = { allergies?: string | null; conditions?: string | null };
export type AlertLabels = { allergies: string; conditions: string };

const clean = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export function hasCustomerAlert(c: AlertSource | null | undefined): boolean {
  return !!c && (clean(c.allergies) !== "" || clean(c.conditions) !== "");
}

/** Allergies first (the safety-critical one). Returns "" when there is nothing to warn about. */
export function buildCustomerAlertText(c: AlertSource | null | undefined, labels: AlertLabels): string {
  if (!c) return "";
  const parts: string[] = [];
  const a = clean(c.allergies);
  const d = clean(c.conditions);
  if (a) parts.push(`${labels.allergies}: ${a}`);
  if (d) parts.push(`${labels.conditions}: ${d}`);
  return parts.join(" | ");
}
