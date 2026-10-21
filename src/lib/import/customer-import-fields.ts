/**
 * Column matching and row cleanup for the bulk importers (customers: name, phone, address, area, credit limit, opening
 * balance; suppliers: name, phone, GSTIN, address, opening balance). Pure functions only, no React or server code, so
 * the browser (preview) and the server actions (the real check, since a client can send anything) share exactly the
 * same rules.
 *
 * Sign convention of an opening balance, always "positive = money the party is owed by the OTHER side":
 *   customer: positive = the customer owes the store;  negative = the store holds the customer's advance.
 *   supplier: positive = the store owes the supplier;  negative = the supplier owes the store.
 */

export const CUSTOMER_IMPORT_MAX_AMOUNT = 99_999_999.99;
export const PHONE_PATTERN = /^[6-9]\d{9}$/; // same rule as lib/validators PHONE_REGEX (kept local so this file stays dependency-free)

export type PartyKind = "customer" | "supplier";

export type PartyImportField = "name" | "phone" | "address" | "area" | "creditLimit" | "gstNo" | "openingBalance" | "oppositeColumn";
export type CustomerImportField = PartyImportField;

/** The fields each kind of file can map, in the order the mapping form shows them. */
export const PARTY_IMPORT_FIELDS: Record<PartyKind, PartyImportField[]> = {
  customer: ["name", "phone", "openingBalance", "oppositeColumn", "creditLimit", "area", "address"],
  supplier: ["name", "phone", "gstNo", "openingBalance", "oppositeColumn", "address"],
};
export const CUSTOMER_IMPORT_FIELDS = PARTY_IMPORT_FIELDS.customer;

// Normalised header text (lower case, letters and digits only) that counts as each field.
const PHONE_ALIASES = ["phone", "phoneno", "phonenumber", "mobile", "mobileno", "mobilenumber", "mobno", "contact", "contactno", "contactnumber", "whatsapp", "whatsappno", "cell", "telephone", "tel"];
const ADDRESS_ALIASES = ["address", "fulladdress", "streetaddress"];
const BALANCE_COMMON = [
  "openingbalance", "opening", "balance", "outstanding", "outstandingbalance", "due", "dues", "closingbalance", "closingbal",
  "clbal", "closing", "netbalance", "balanceamount", "balanceamt", "outstandingamount", "pending", "pendingamount", "amountdue", "amount",
];

const ALIASES: Record<PartyKind, Partial<Record<PartyImportField, string[]>>> = {
  customer: {
    // "particulars" / "ledgername" / "accountname" are what Tally, Busy and Marg call the party column.
    name: ["name", "customername", "customer", "partyname", "party", "patientname", "clientname", "accountname", "ledgername", "particulars", "ledger"],
    phone: PHONE_ALIASES,
    // A customer's DEBIT balance is what they owe, so "debit" / "dr" is the main column in accounting exports.
    openingBalance: [...BALANCE_COMMON, "udhaar", "udhar", "creditbalance", "receivable", "baki", "debit", "dr", "debitamount", "debitamt"],
    // Only for files with SEPARATE Debit and Credit columns: the Credit column is money the store owes the customer.
    oppositeColumn: ["credit", "cr", "creditamount", "creditamt"],
    creditLimit: ["creditlimit", "limit", "creditlimitamount"],
    area: ["area", "locality", "city", "location", "town"],
    address: ADDRESS_ALIASES,
  },
  supplier: {
    name: ["name", "suppliername", "supplier", "vendor", "vendorname", "stockist", "distributor", "partyname", "party", "companyname", "company", "accountname", "ledgername", "particulars", "ledger"],
    phone: PHONE_ALIASES,
    gstNo: ["gst", "gstno", "gstin", "gstnumber", "gstinno", "gstregno"],
    // What the store owes a supplier is the CREDIT side of its ledger.
    openingBalance: [...BALANCE_COMMON, "payable", "payables", "creditbalance", "creditor", "credit", "cr", "creditamount", "creditamt"],
    oppositeColumn: ["debit", "dr", "debitamount", "debitamt"],
    address: ADDRESS_ALIASES,
  },
};

export const normalizeHeader = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export type ColumnMapping = Record<PartyImportField, string | null>;

/** Best-guess mapping from the file's headers to our fields. Exact matches first, then "header contains alias". */
export function autoMapColumns(headers: string[], kind: PartyKind = "customer"): ColumnMapping {
  const mapping: ColumnMapping = { name: null, phone: null, address: null, area: null, creditLimit: null, gstNo: null, openingBalance: null, oppositeColumn: null };
  const used = new Set<string>();
  const normalized = headers.map((h) => ({ header: h, key: normalizeHeader(h) }));
  const fields = PARTY_IMPORT_FIELDS[kind];
  const aliases = (field: PartyImportField) => ALIASES[kind][field] ?? [];

  for (const field of fields) {
    const hit = normalized.find((h) => !used.has(h.header) && aliases(field).includes(h.key));
    if (hit) {
      mapping[field] = hit.header;
      used.add(hit.header);
    }
  }
  for (const field of fields) {
    // The short "credit"/"debit"/"cr"/"dr" words would match too much ("Credit Days", "Credit Note"), so the
    // second money column is exact-match only.
    if (mapping[field] || field === "oppositeColumn") continue;
    const hit = normalized.find(
      (h) => !used.has(h.header) && h.key.length > 0 && aliases(field).some((a) => a.length >= 4 && h.key.includes(a)),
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
 * Money cells as people really write them: 1500, "1,500.50", "₹ 2,000", "Rs.300/-", "(450)" or "-450" (negative), and
 * accounting-software style "1500 Dr" / "450 Cr". For a CUSTOMER "Dr" is what they owe (positive) and "Cr" is an advance
 * (negative); for a SUPPLIER it is the other way round (`drIsPositive = false`: "Cr" = we owe them = positive). Blank,
 * "-", "nil", "NA" and zero all mean "no balance" and give null.
 */
export function parseAmountCell(raw: unknown, drIsPositive = true): AmountParse {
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
    if ((suffix[2].toLowerCase() === "dr") === drIsPositive) posIndicators++;
    else negIndicators++;
  } else {
    const prefix = s.match(/^(dr|cr)\.?(.*)$/i);
    if (prefix) {
      s = prefix[2];
      if ((prefix[1].toLowerCase() === "dr") === drIsPositive) posIndicators++;
      else negIndicators++;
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

export type PartyImportRow = {
  rowNumber: number; // the row in the spreadsheet (header = 1), shown in messages
  name: string;
  phone: string | null;
  address: string | null;
  /** Customers only. */
  area: string | null;
  /** Customers only. */
  creditLimit: number | null;
  /** Suppliers only: 15-character GSTIN, upper-case. */
  gstNo: string | null;
  /** Signed, see the convention at the top of this file. Null = none. */
  openingBalance: number | null;
};
export type CustomerImportRow = PartyImportRow;

export type CustomerImportProblemCode =
  | "missingName"
  | "nameTooLong"
  | "invalidPhone"
  | "phoneScientific"
  | "invalidBalance"
  | "invalidCreditLimit"
  | "invalidGstin"
  | "duplicateInFile";

export type CustomerImportProblem = { rowNumber: number; name: string; code: CustomerImportProblemCode };
export type PartyImportProblem = CustomerImportProblem;

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Lower-case, single-spaced name: the same notion of "same name" the app's own duplicate check uses. */
export const normalizeName = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Two rows are the same customer when name AND phone match (people in a family can share one phone number). */
export const customerKey = (phone: string | null, name: string) => `${phone ?? ""}|${normalizeName(name)}`;

export function buildPartyRows(
  rows: Record<string, unknown>[],
  mapping: ColumnMapping,
  kind: PartyKind = "customer",
): { valid: PartyImportRow[]; problems: PartyImportProblem[] } {
  const valid: PartyImportRow[] = [];
  const problems: PartyImportProblem[] = [];
  const seen = new Set<string>();
  const cell = (row: Record<string, unknown>, field: PartyImportField) => (mapping[field] ? row[mapping[field] as string] : null);
  // "Dr" is positive for a customer and negative for a supplier (see parseAmountCell).
  const drIsPositive = kind === "customer";

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const name = cellText(cell(row, "name"));
    const problem = (code: CustomerImportProblemCode) => problems.push({ rowNumber, name, code });

    if (!name) return problem("missingName");
    if (name.length > 200) return problem("nameTooLong");

    const phone = normalizePhoneCell(cell(row, "phone"));
    if (!phone.ok) return problem(phone.code);

    const balance = parseAmountCell(cell(row, "openingBalance"), drIsPositive);
    if (!balance.ok) return problem("invalidBalance");

    // Files with separate Debit / Credit columns: net = the main column minus the opposite one.
    const opposite = mapping.oppositeColumn ? parseAmountCell(cell(row, "oppositeColumn"), drIsPositive) : null;
    if (opposite && !opposite.ok) return problem("invalidBalance");
    let openingBalance = balance.value;
    if (opposite && opposite.value !== null) {
      const net = Math.round(((balance.value ?? 0) - Math.abs(opposite.value)) * 100) / 100;
      if (Math.abs(net) > CUSTOMER_IMPORT_MAX_AMOUNT) return problem("invalidBalance");
      openingBalance = net === 0 ? null : net;
    }

    let creditLimit: number | null = null;
    if (kind === "customer") {
      const limit = parseAmountCell(cell(row, "creditLimit"));
      if (!limit.ok || (limit.value !== null && limit.value < 0)) return problem("invalidCreditLimit");
      creditLimit = limit.value;
    }

    let gstNo: string | null = null;
    if (kind === "supplier") {
      const gst = cellText(cell(row, "gstNo")).replace(/\s/g, "").toUpperCase();
      if (gst) {
        if (!GSTIN_PATTERN.test(gst)) return problem("invalidGstin");
        gstNo = gst;
      }
    }

    const key = customerKey(phone.value, name);
    if (seen.has(key)) return problem("duplicateInFile");
    seen.add(key);

    valid.push({
      rowNumber,
      name,
      phone: phone.value,
      address: cellText(cell(row, "address")).slice(0, 500) || null,
      area: kind === "customer" ? cellText(cell(row, "area")).slice(0, 200) || null : null,
      creditLimit,
      gstNo,
      openingBalance,
    });
  });

  return { valid, problems };
}

export const buildCustomerRows = (rows: Record<string, unknown>[], mapping: ColumnMapping) => buildPartyRows(rows, mapping, "customer");

// ---------------------------------------------------------------------------------------------------------------
// Possible duplicates: someone in the file who is probably already a customer under a slightly different spelling.
// Exact matches (same name AND phone) are NOT flagged here: the server already treats those as "existing".
// ---------------------------------------------------------------------------------------------------------------

export type ExistingCustomerEntry = { name: string; phone: string | null };
export type SimilarMatch = { name: string; phone: string | null };

const TITLES = new Set(["mr", "mrs", "ms", "shri", "shree", "smt", "sri", "dr", "m/s", "ms."]);

/** Lower-case words without dots, commas and common titles ("Mr. Ramesh  Kumar" -> ["ramesh", "kumar"]). */
function nameTokens(name: string): string[] {
  return normalizeName(name)
    .replace(/[.,]/g, " ")
    .split(" ")
    .filter((w) => w && !TITLES.has(w));
}

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Same person, different spelling: a few typos, or one name is a subset of the other's words ("Ramesh" / "Ramesh Kumar"). */
export function namesLookSimilar(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  const ja = ta.join(" ");
  const jb = tb.join(" ");
  if (ja === jb) return true;
  const [small, big] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (small.length >= 1 && small.every((w) => big.includes(w)) && small.join("").length >= 4) return true;
  // Short names get no typo allowance (Ram / Raj are different people); longer ones allow 1-2 slips.
  const limit = Math.min(2, Math.floor(Math.min(ja.length, jb.length) / 5));
  return limit > 0 && editDistance(ja, jb, limit) <= limit;
}

export type SimilarityIndex = {
  byPhone: Map<string, ExistingCustomerEntry[]>;
  byName: Map<string, ExistingCustomerEntry[]>;
};

export function buildSimilarityIndex(existing: ExistingCustomerEntry[]): SimilarityIndex {
  const byPhone = new Map<string, ExistingCustomerEntry[]>();
  const byName = new Map<string, ExistingCustomerEntry[]>();
  for (const e of existing) {
    if (e.phone) byPhone.set(e.phone, [...(byPhone.get(e.phone) ?? []), e]);
    const key = normalizeName(e.name);
    byName.set(key, [...(byName.get(key) ?? []), e]);
  }
  return { byPhone, byName };
}

/**
 * The existing customer this row is probably the same person as, or null.
 *  - same phone, a similarly spelled name (typo, missing surname)
 *  - same name, but the file has no phone while the existing customer has one (or the other way round)
 * Same name with two DIFFERENT phone numbers is left alone: common names really are different people.
 */
export function findSimilarCustomer(row: { name: string; phone: string | null }, index: SimilarityIndex): SimilarMatch | null {
  const key = normalizeName(row.name);
  if (row.phone) {
    for (const e of index.byPhone.get(row.phone) ?? []) {
      if (normalizeName(e.name) !== key && namesLookSimilar(row.name, e.name)) return e;
    }
    for (const e of index.byName.get(key) ?? []) {
      if (!e.phone) return e; // the same person was saved before without a phone number
    }
    return null;
  }
  for (const e of index.byName.get(key) ?? []) {
    if (e.phone) return e; // the file has the name only; the store already has them with a number
  }
  return null;
}
