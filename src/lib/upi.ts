// UPI payment-QR helpers. Pure (no Node/Next imports): used by the settings
// card in the browser and by the invoice/receipt pages on the server.
//
// A UPI QR is just text: upi://pay?pa=<vpa>&pn=<name>[&mc=..&tr=..&sign=..].
// We store what the owner's own QR contains, then per bill add the amount (am),
// currency (cu) and a note (tn) so the customer's app opens with it filled in.

export const VPA_RE = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9]{2,64}$/;

export type ParsedUpi = {
  vpa: string;
  payeeName: string | null;
  payload: string; // the normalised original code
  signed: boolean; // merchant QR with a signature: must not be modified
};

// URLSearchParams.toString() writes spaces as "+", which some UPI apps show
// literally ("KIRTI+ENTERPRISES"). Use %20, and keep "@" readable like bank QRs do.
function serialize(params: URLSearchParams) {
  return [...params.entries()]
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replace(/%40/g, "@")}`)
    .join("&");
}

export function isValidVpa(value: string) {
  return VPA_RE.test(value.trim());
}

/** Read a scanned QR's text. Returns null if it isn't a UPI payment code. */
export function parseUpiQr(text: string): ParsedUpi | null {
  const raw = text.trim();
  if (!/^upi:\/\/pay\?/i.test(raw)) return null;
  const query = raw.slice(raw.indexOf("?") + 1);
  const params = new URLSearchParams(query);
  // A code with any field repeated (e.g. two payee IDs) is refused: apps
  // disagree on which copy wins, so a tampered QR could show the owner one
  // UPI ID while customers' apps pay another.
  const keys = [...params.keys()].map((k) => k.toLowerCase());
  if (new Set(keys).size !== keys.length) return null;
  const vpa = (params.get("pa") ?? "").trim();
  if (!isValidVpa(vpa)) return null;
  const name = params.get("pn")?.trim() || null;
  // A signed merchant code is kept byte-for-byte (any change breaks the signature).
  if (params.has("sign")) {
    return raw.length <= 1024 ? { vpa, payeeName: name, payload: raw, signed: true } : null;
  }
  // A static code shouldn't carry an amount; drop any so we control it per bill.
  params.delete("am");
  return {
    vpa,
    payeeName: name,
    payload: `upi://pay?${serialize(params)}`.slice(0, 1024),
    signed: false,
  };
}

/** A code built from a typed UPI ID (no QR uploaded). */
export function upiFromVpa(vpa: string, payeeName: string | null): ParsedUpi {
  const params = new URLSearchParams({ pa: vpa.trim() });
  if (payeeName?.trim()) params.set("pn", payeeName.trim().slice(0, 100));
  return { vpa: vpa.trim(), payeeName: payeeName?.trim() || null, payload: `upi://pay?${serialize(params)}`, signed: false };
}

/**
 * The code to print on one bill. With an amount, the customer's UPI app opens
 * with it filled in. A signed merchant QR is printed exactly as issued (adding
 * fields would break its signature and make some apps warn the customer).
 */
export function upiPayloadForBill(stored: { payload: string; signed: boolean }, amount: number | null, note: string | null): string {
  if (stored.signed) return stored.payload;
  const params = new URLSearchParams(stored.payload.slice(stored.payload.indexOf("?") + 1));
  // Only a real, positive amount (after rounding to paise) is filled in.
  const paise = amount !== null && Number.isFinite(amount) ? Math.round(amount * 100) : 0;
  if (paise > 0) {
    params.set("am", (paise / 100).toFixed(2));
    params.set("cu", "INR");
  } else {
    params.delete("am");
  }
  if (note) params.set("tn", note.slice(0, 50));
  return `upi://pay?${serialize(params)}`;
}
