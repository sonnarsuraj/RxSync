// Manual trial-to-Pro upgrade path — no payment gateway yet (Razorpay/Stripe
// deferred), so this is Suraj's real WhatsApp number, used wherever a store
// owner is offered a way to reach out and upgrade (trial badge dialog,
// trial-ended page, Settings > Plan & Billing). One shared constant, not a
// literal repeated per call site — if it ever changes, or a real gateway
// replaces this path entirely, there's exactly one place to update.
export const SUPPORT_WHATSAPP_NUMBER = "9272850850";

// India-only normalization: a bare 10-digit mobile number gets the 91 country
// code prefixed; anything else (already has a country code, has a leading 0,
// etc.) is passed through digit-stripped as-is.
export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

export function buildWhatsAppShareUrl(phone: string, message: string): string {
  return `https://wa.me/${normalizeIndianPhone(phone)}?text=${encodeURIComponent(message)}`;
}

// A normalized number that's too short to be a real phone number (e.g. the
// input was non-numeric junk) would still build a URL — just one pointing
// at wa.me with no actual recipient. Used to keep "Send" disabled until
// there's a plausible number, rather than only checking the raw field isn't
// blank.
export function isPlausiblePhone(raw: string): boolean {
  return normalizeIndianPhone(raw).length >= 10;
}
