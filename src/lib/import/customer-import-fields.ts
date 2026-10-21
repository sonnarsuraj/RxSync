/**
 * Column matching and row cleanup for the bulk customer importer (name, phone, address, area, credit limit, opening
 * balance). Pure functions only, no React or server code, so the browser (preview) and the server action (the real
 * check, since a client can send anything) share exactly the same rules.
 */

export const CUSTOMER_IMPORT_MAX_AMOUNT = 99_999_999.99;
export const PHONE_PATTERN = /^[6-9]\d{9}$/; // same rule as lib/validators PHONE_REGEX (kept local so this file stays dependency-free)

export type CustomerImportField = "name" | "phone" | "address" | "area" | "creditLimit" | "openingBalance";

export const CUSTOMER_IMPORT_FIELDS: CustomerImportField[] = [
  "name",
  "phone",
  "openingBalance",
  "creditLimit",
  "area",
  "address",
];

// Normalised header text (lower case, letters and digits only) that counts as each field.
const ALIASES: Record<CustomerImportField, string[]> = {
  name: ["name", "customername", "customer", "partyname", "party", "patientname", "clientname", "accountname", "ledgername"],
  phone: ["phone", "phoneno", "phonenumber", "mobile", "mobileno", "mobilenumber", "contact", "contactno", "contactnumber", "whatsapp", "whatsappno", "cell"],
  openingBalance: [
    "openingbalance", "opening", "balance", "outstanding", "outstandingbalance", "due", "dues", "udhaar", "udhar",
    "creditbalance", "closingbalance", "pending", "pendingamount", "amountdue", "receivable", "amount", "baki",
  ],
  creditLimit: ["creditlimit", "limit", "creditlimitamount"],
  area: ["area", "locality", "city", "location", "town"],
  address: ["address", "fulladdress", "streetaddress"],
};

export const normalizeHeader = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export type ColumnMapping = Record<CustomerImportField, string | null>;

/** Best-guess mapping from the file's headers to our fields. Exact matches first, then "header contains alias". */
export function autoMapColumns(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = { name: null, phone: null, address: null, area: null, creditLimit: null, openingBalance: null };
  const used = new Set<string>();
  const normalized = headers.map((h) => ({ header: h, key: normalizeHeader(h) }));

  for (const field of CUSTOMER_IMPORT_FIELDS) {
    const hit = normalized.find((h) => !used.has(h.header) && ALIASES[field].includes(h.key));
    if (hit) {
      mapping[field] = hit.header;
      used.add(hit.header);
    }
  }
  for (const field of CUSTOMER_IMPORT_FIELDS) {
    if (mapping[field]) continue;
    const hit = normalized.find(
      (h) => !used.has(h.header) && h.key.length > 0 && ALIASES[field].some((a) => a.length >= 4 && h.key.includes(a)),
    );
    if (hit) {
      mapping[field] = hit.header;
      used.add(hit.header);
    }
  }
  return mapping;
}

const cellText = (raw: unknown): string => (raw === null || raw === undefined ? "" : String(raw)).replace(/\s+/g, " ").trim();

export type AmountParse = { ok: true; value: number | null } | { ok: false };

/**
 * Money cells as people really write them: 1500, "1,500.50", "₹ 2,000", "Rs.300/-", "(450)" or "-450" (the store owes
 * the customer), and accounting-software style "1500 Dr" (customer owes) / "450 Cr" (store owes). Blank, "-", "nil",
 * "NA" and zero all mean "no balance" and give null.
 */
export function parseAmountCell(raw: unknown): AmountParse {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { ok: false };
    return finishAmount(raw);
  }
  let s = cellText(raw);
  if (s === "") return { ok: true, value: null };
  if (/^(-+|nil|na|n\/a|none|null)$/i.test(s)) return { ok: true, value: null };

  s = s.replace(/₹|\brs\.?|\binr\b|\/-/gi, "").replace(/,/g, "").replace(/\s+/g, "");
  let negIndicators = 0;
  let posIndicators = 0;

  const suffix = s.match(/^(.*?)(dr|cr)\.?$/i);
  if (suffix) {
    s = suffix[1];
    if (suffix[2].toLowerCase() === "cr") negIndicators++;
    else posIndicators++;
  } else {
    const prefix = s.match(/^(dr|cr)\.?(.*)$/i);
    if (prefix) {
      s = prefix[2];
      if (prefix[1].toLowerCase() === "cr") negIndicators++;
      else posIndicators++;
    }
  }
  const paren = s.match(/^\((.*)\)$/);
  if (paren) {
    s = paren[1];
    negIndicators++;
  }
  if (s.startsWith("-")) {
    s = s.slice(1);
    negIndicators++;
  } else if (s.endsWith("-")) {
    s = s.slice(0, -1);
    negIndicators++;
  }
  if (s.startsWith("+")) s = s.slice(1);

  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(s)) return { ok: false };
  // "-450 Cr" or "(450) Dr" says two different things; refuse to guess.
  if (negIndicators + posIndicators > 1) return { ok: false };
  const n = Number(s);
  return finishAmount(negIndicators > 0 ? -n : n);
}

function finishAmount(n: number): AmountParse {
  const rounded = Math.round(n * 100) / 100;
  if (Math.abs(rounded) > CUSTOMER_IMPORT_MAX_AMOUNT) return { ok: false };
  return { ok: true, value: rounded === 0 ? null : rounded };
}

export type PhoneParse = { ok: true; value: string | null } | { ok: false; code: "invalidPhone" | "phoneScientific" };

/** 10-digit Indian mobile. Tolerates spaces/dashes, "+91"/"91"/"0" prefixes, "9876543210.0" from CSV, and a second number after "/" or ",". */
export function normalizePhoneCell(raw: unknown): PhoneParse {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { ok: false, code: "invalidPhone" };
    if (!Number.isInteger(raw)) return { ok: false, code: "phoneScientific" };
    return finishPhone(String(raw));
  }
  const text = cellText(raw);
  if (text === "") return { ok: true, value: null };
  // Excel turned a long number into 9.87654E+09 and the digits are already lost.
  if (/^\d(\.\d+)?e\+?\d+$/i.test(text.replace(/\s/g, ""))) return { ok: false, code: "phoneScientific" };
  const first = text.split(/[\/,;]/)[0];
  return finishPhone(first.replace(/\.0+$/, ""));
}

function finishPhone(text: string): PhoneParse {
  let digits = text.replace(/[^\d]/g, "");
  if (digits === "") return { ok: true, value: null };
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return PHONE_PATTERN.test(digits) ? { ok: true, value: digits } : { ok: false, code: "invalidPhone" };
}

export type CustomerImportRow = {
  rowNumber: number; // the row in the spreadsheet (header = 1), shown in messages
  name: string;
  phone: string | null;
  address: string | null;
  area: string | null;
  creditLimit: number | null;
  /** Signed: positive = customer owes the store, negative = the store owes the customer (advance). Null = none. */
  openingBalance: number | null;
};

export type CustomerImportProblemCode =
  | "missingName"
  | "nameTooLong"
  | "invalidPhone"
  | "phoneScientific"
  | "invalidBalance"
  | "invalidCreditLimit"
  | "duplicateInFile";

export type CustomerImportProblem = { rowNumber: number; name: string; code: CustomerImportProblemCode };

/** Lower-case, single-spaced name: the same notion of "same name" the app's own duplicate check uses. */
export const normalizeName = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Two rows are the same customer when name AND phone match (people in a family can share one phone number). */
export const customerKey = (phone: string | null, name: string) => `${phone ?? ""}|${normalizeName(name)}`;

export function buildCustomerRows(
  rows: Record<string, unknown>[],
  mapping: ColumnMapping,
): { valid: CustomerImportRow[]; problems: CustomerImportProblem[] } {
  const valid: CustomerImportRow[] = [];
  const problems: CustomerImportProblem[] = [];
  const seen = new Set<string>();
  const cell = (row: Record<string, unknown>, field: CustomerImportField) => (mapping[field] ? row[mapping[field] as string] : null);

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const name = cellText(cell(row, "name"));
    const problem = (code: CustomerImportProblemCode) => problems.push({ rowNumber, name, code });

    if (!name) return problem("missingName");
    if (name.length > 200) return problem("nameTooLong");

    const phone = normalizePhoneCell(cell(row, "phone"));
    if (!phone.ok) return problem(phone.code);

    const balance = parseAmountCell(cell(row, "openingBalance"));
    if (!balance.ok) return problem("invalidBalance");

    const limit = parseAmountCell(cell(row, "creditLimit"));
    if (!limit.ok || (limit.value !== null && limit.value < 0)) return problem("invalidCreditLimit");

    const key = customerKey(phone.value, name);
    if (seen.has(key)) return problem("duplicateInFile");
    seen.add(key);

    valid.push({
      rowNumber,
      name,
      phone: phone.value,
      address: cellText(cell(row, "address")).slice(0, 500) || null,
      area: cellText(cell(row, "area")).slice(0, 200) || null,
      creditLimit: limit.value,
      openingBalance: balance.value,
    });
  });

  return { valid, problems };
}
