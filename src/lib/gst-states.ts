// GST state codes (first two digits of a GSTIN) for "Place of Supply" on
// invoices and in GSTR exports. Pure, shared by server and client.

export const GST_STATES: Record<string, string> = {
  "01": "Jammu & Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman & Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
};

const GSTIN_RE = /^[0-9]{2}[A-Z0-9]{13}$/;

/** Normalised GSTIN (upper case, no spaces) or null if it isn't one. */
export function normalizeGstin(value: string | null | undefined): string | null {
  const v = (value ?? "").replace(/\s/g, "").toUpperCase();
  return GSTIN_RE.test(v) ? v : null;
}

/** "30-Goa" style place of supply for a GSTIN, or null. */
export function placeOfSupply(gstin: string | null | undefined): string | null {
  const g = normalizeGstin(gstin);
  if (!g) return null;
  const code = g.slice(0, 2);
  return `${code}-${GST_STATES[code] ?? "State"}`;
}
