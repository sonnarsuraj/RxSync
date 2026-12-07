// Thermal roll width for the counter receipt, shared by the server page and the client toggle (plain module: values
// from a "use client" file are not callable on the server).

/** Remembers the roll width for this browser, so the next receipt prints the same way. */
export const ROLL_COOKIE = "rx_receipt_roll";

/** 80 = 3-inch roll (72mm printable) · 58 = 2-inch roll (48mm printable). */
export type Roll = 58 | 80;

export function parseRoll(value: string | undefined | null): Roll {
  return value === "58" ? 58 : 80;
}
