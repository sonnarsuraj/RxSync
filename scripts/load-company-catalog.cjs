/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Loads a manufacturer's product list into the shared drug_reference_catalog (the lookup behind the
// Add Medicine form for every store). It never touches `medicines` (store stock).
//
//   node scripts/load-company-catalog.cjs cipla            dry run, prints stats and samples
//   node scripts/load-company-catalog.cjs cipla --apply    inserts into SUPABASE_DB_URL
//   node scripts/load-company-catalog.cjs mankind [--apply]
//
// Every inserted row carries its own `source`, so a load can be undone with:
//   delete from public.drug_reference_catalog where source = '<source below>';
// Rows whose name + company already exist in the catalog are skipped, so re-running is safe.
const fs = require("fs");
const path = require("path");

const SETS = {
  cipla: {
    file: "cipla-generic-product-list.tsv",
    company: "Cipla Ltd",
    source: "web:cipla-generic-product-list",
    // Columns: brand, molecule, dosage form
    row: ([brand, molecule, form]) => ({ brand, molecule, form, packLabel: null }),
  },
  mankind: {
    file: "mankind-prime-catalogue.tsv",
    company: "Mankind Pharma Ltd",
    source: "pdf:mankind-prime-catalogue",
    // Columns: brand, composition, form, pack ("10" strip size, or "30ml"/"15gm")
    row: ([brand, molecule, form, packLabel]) => ({ brand, molecule, form, packLabel }),
  },
};

// Obvious misspellings in the source list that would otherwise hurt search by generic name.
const TYPOS = {
  CEITRIZINE: "CETIRIZINE", CETRIZINE: "CETIRIZINE", CETERIZINE: "CETIRIZINE", AZITHYROMYCIN: "AZITHROMYCIN",
  GLIMEPRIDE: "GLIMEPIRIDE", LEVFLOXACIN: "LEVOFLOXACIN", HYDROCHLOROTHAIZE: "HYDROCHLOROTHIAZIDE",
  ETHAMSULATE: "ETHAMSYLATE", GUAPHENESIN: "GUAIPHENESIN", ATORVASTAIN: "ATORVASTATIN", ATORVASTATION: "ATORVASTATIN",
  PROTIEN: "PROTEIN", DEXTROMETHRPHAN: "DEXTROMETHORPHAN", DEXTROMEHORPHAN: "DEXTROMETHORPHAN",
  PPARACETAMOL: "PARACETAMOL", FFERRIC: "FERRIC", CYNACOBALAMIN: "CYANOCOBALAMIN", SALENIUM: "SELENIUM",
  LODINE: "IODINE", CHLOROZOXAZONE: "CHLORZOXAZONE", DIHYDROUCHLORIDE: "DIHYDROCHLORIDE",
  HYDROCLORIDE: "HYDROCHLORIDE", HYDROCLORIDE: "HYDROCHLORIDE", CHLORPHENIRANMINE: "CHLORPHENIRAMINE",
  SERRATIOPEPTIDSE: "SERRATIOPEPTIDASE", SERRATIOPEPTIDAS: "SERRATIOPEPTIDASE", METACLOPRAMIDE: "METOCLOPRAMIDE",
  DOMPERIDON: "DOMPERIDONE", PARACETAMOLD: "PARACETAMOL", DEXTROMETHRPHAN: "DEXTROMETHORPHAN", LLOSARTAN: "LOSARTAN",
  HYDROROMINE: "HYDROBROMIDE", CLORIDE: "CHLORIDE", AMONIUM: "AMMONIUM", HEMIHYDRADE: "HEMIHYDRATE",
};
const KEEP_UPPER = new Set(["DT", "SR", "MR", "IV", "CV", "DS", "XT", "OZ", "MD", "NF", "PR", "SP", "AP", "HD", "LS", "LB", "XL", "RF", "AM", "AMH", "CT", "TZ", "BL", "FX", "ASP", "DSR", "UD", "D3", "B6", "HCL", "RTD", "CCZ", "TH4", "TH8", "AX", "DX", "GM", "OC", "NT", "PM1", "PM2", "VM", "M1", "M2", "SB", "L", "M", "D", "F", "H", "O", "P", "R", "S", "T", "A", "E", "C", "K", "N"]);
const PHARMA_SUFFIX = /\b(I\.?P\.?|B\.?P\.?|U\.?S\.?P\.?|USP-NF)\b\.?/gi;

const FORM_WORD = {
  TAB: "Tablet", TABS: "Tablet", TABLETS: "Tablet", CAP: "Capsule", CAPS: "Capsule", CAPSULES: "Capsule",
  SYRUP: "Syrup", SUSP: "Suspension", "SUSPN.": "Suspension", SUSPENSION: "Suspension", "DRY SYRUP": "Dry Syrup",
  DROPS: "Drops", INJ: "Injection", INJECTION: "Injection", INFUSION: "Infusion", CREAM: "Cream", OINTMENT: "Ointment",
  GEL: "Gel", LOTION: "Lotion", SOLUTION: "Solution", SACHET: "Sachet", POWDER: "Powder", TOOTHPASTE: "Toothpaste",
  KIT: "Kit", SPRAY: "Spray", LIQUID: "Liquid", EMULSION: "Emulsion", SHAMPOO: "Shampoo", SOAP: "Soap",
  EXPECTORANT: "Expectorant", REPSULES: "Respules", "DUSTING POWDER": "Dusting Powder",
};
const UNIT_BY_FORM = {
  Tablet: "tablet", Capsule: "capsule", Injection: "vial", Infusion: "bottle", Syrup: "bottle", Suspension: "bottle",
  "Dry Syrup": "bottle", Drops: "bottle", Solution: "bottle", Lotion: "bottle", Liquid: "bottle", Emulsion: "bottle",
  Shampoo: "bottle", Expectorant: "bottle", Spray: "bottle", Cream: "tube", Ointment: "tube", Gel: "tube",
  Toothpaste: "tube", Sachet: "sachet", Powder: "pack", "Dusting Powder": "pack", Kit: "kit", Soap: "piece", Respules: "ampoule",
};
// Not medicines: no HSN/GST is assumed for them (rate depends on the product, so nobody should see a made-up one).
const NON_MEDICINE = /mosquito|xymos|protein powder|toothpaste|denta-age/i;

const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();

function titleSegment(seg) {
  const m = seg.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/);
  const [, pre, core, post] = m;
  if (!core || /\d/.test(core)) return seg;
  const up = core.toUpperCase();
  if (KEEP_UPPER.has(up) && core.length <= 4) return pre + up + post;
  return pre + core.charAt(0).toUpperCase() + core.slice(1).toLowerCase() + post;
}

function titleWords(text, keepUnits) {
  return clean(text)
    .split(" ")
    .map((w) => {
      let out = w.split(/([-/])/).map((seg) => (seg === "-" || seg === "/" ? seg : titleSegment(seg))).join("");
      if (keepUnits) out = out.replace(/(\d)\s*(MG|MCG|GM|G|ML|IU)b/gi, (_, d, u) => d + u.toLowerCase());
      return out;
    })
    .join(" ");
}

function fixTypos(s) {
  return s.replace(/[A-Za-z]+/g, (w) => TYPOS[w.toUpperCase()] ?? w);
}

function genericName(molecule) {
  let g = fixTypos(clean(molecule))
    .replace(/\(\s*AS [^)]*\)/gi, "")
    .replace(/\bEXCIPIENTS?\.? ?Q ?\.? ?S\.?/gi, "")
    .replace(/\bEACH [0-9. ]*ML CONTAINS\b/gi, "")
    .replace(/(?<![A-Za-z])(IP|BP|USP)(?=\.?\d)/gi, "").replace(PHARMA_SUFFIX, "")
    .replace(/\s*\+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  g = g.replace(/(\d)\s*(MG|MCG|GM|G|ML|IU)\b/gi, (_, d, u) => d + u.toLowerCase());
  const out = g
    .split(" ")
    .map((w) => (/\d/.test(w) || w === "+" || w === "/" ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
  return out.slice(0, 300) || null;
}

function buildRow(set, raw, category) {
  const { brand, molecule, form, packLabel } = set.row(raw);
  if (!clean(brand)) return null;
  const formKey = clean(form).toUpperCase();
  const formWord = FORM_WORD[formKey] ?? titleWords(form, false);

  // Strip trailing pack counts ("10'S"), "(BLISTER)", stray "*", and form words; the form is re-added once at the end.
  let b = clean(brand).replace(/\*/g, "");
  let pack = null;
  const packMatch = b.match(/(\d+)\s*'S\b/i);
  if (packMatch) pack = Number(packMatch[1]);
  b = b
    .replace(/\d+\s*'S\b/gi, "")
    .replace(/\((BLISTER|NEW|AMBER|GOLDEN|BLUE|W|G|R|O)\)/gi, (m) => (/BLISTER/i.test(m) ? "" : m))
    .replace(/\b(TABS?|TABLETS?|CAPS?|CAPSULES?|SYP|SYRUP|SUSP\.?|SUSPN\.?|INJN|INJ|INJECTION)\b\.?/gi, "")
    .replace(/\s+-\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  const nameBase = titleWords(b, true).replace(/(\d)\s*(gms?|gm|ml)\b/gi, (_, d, u) => d + u.toLowerCase().replace("gms", "gm"));
  // Don't repeat the form when the brand already says it ("Ciproview Eye Drops" + Drops).
  const formAlready = new RegExp(`(^|[^A-Za-z])${formWord.split(" ").pop()}(s)?([^A-Za-z]|$)`, "i").test(nameBase);
  const name = (formAlready ? nameBase : `${nameBase} ${formWord}`).replace(/\s+/g, " ").trim();

  const unit = UNIT_BY_FORM[formWord] ?? "unit";
  let packSize = pack ?? 1;
  if (packLabel && /^\d+$/.test(clean(packLabel)) && (unit === "tablet" || unit === "capsule")) packSize = Number(packLabel);
  if (packLabel && /^\d+$/.test(clean(packLabel)) && unit === "vial") packSize = 1;
  if (!Number.isInteger(packSize) || packSize < 1 || packSize > 10000) packSize = 1;

  const isMedicine = !NON_MEDICINE.test(`${brand} ${molecule}`);
  return {
    name: name.slice(0, 200),
    generic_name: genericName(molecule),
    company: set.company,
    category: category,
    hsn_code: isMedicine ? "3004" : null,
    gst_percent: isMedicine ? 5 : null,
    pack_size: packSize,
    unit_label: unit,
    source: set.source,
    source_ref: clean(brand).slice(0, 120),
    _key: `${name.toLowerCase()}|${(genericName(molecule) || "").toLowerCase()}`,
  };
}

(async () => {
  const setName = process.argv[2];
  const apply = process.argv.includes("--apply");
  const set = SETS[setName];
  if (!set) { console.error("usage: node scripts/load-company-catalog.cjs <cipla|mankind> [--apply]"); process.exit(1); }

  const text = fs.readFileSync(path.join(__dirname, "data", set.file), "utf8").replace(/^﻿/, "");
  const rows = [];
  const seen = new Set();
  let category = "allopathy";
  let dupes = 0, malformed = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line.startsWith("## ")) { category = /ayurvedic/i.test(line) ? "ayurvedic" : "allopathy"; continue; }
    const cols = line.split("\t");
    if (cols.length < 3) { malformed++; continue; }
    const r = buildRow(set, cols, category);
    if (!r) { malformed++; continue; }
    if (seen.has(r._key)) { dupes++; continue; }
    seen.add(r._key);
    rows.push(r);
  }
  console.log(`${setName}: parsed ${rows.length} products | duplicates inside file: ${dupes} | malformed lines: ${malformed}`);

  const env = {};
  for (const l of fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8").split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  const { Client } = require(path.join(__dirname, "..", "node_modules", "pg"));
  const c = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Skip products this company already has in the catalog (any source): same normalised name.
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const companyPattern = `${set.company.split(" ")[0].toLowerCase()}%`;
  const existing = await c.query("select name from public.drug_reference_catalog where lower(company) like $1", [companyPattern]);
  const have = new Set(existing.rows.map((r) => norm(r.name)));
  const already = await c.query("select count(*)::int n from public.drug_reference_catalog where source = $1", [set.source]);
  const fresh = rows.filter((r) => !have.has(norm(r.name)));
  console.log(`already in catalog for ${set.company}: ${existing.rowCount} rows | same name present: ${rows.length - fresh.length} | already loaded from this source: ${already.rows[0].n} | to insert: ${fresh.length}`);
  console.log("sample:", JSON.stringify(fresh.slice(0, 4).map(({ _key, ...r }) => r), null, 1));
  const noGst = fresh.filter((r) => r.gst_percent === null).map((r) => r.name);
  if (noGst.length) console.log("no HSN/GST assigned (not medicines):", noGst.join("; "));

  if (!apply) { console.log("DRY RUN - nothing written. Add --apply to insert."); await c.end(); return; }
  if (already.rows[0].n > 0) { console.log("This source is already loaded. Delete its rows first to reload. Nothing written."); await c.end(); return; }

  await c.query("begin");
  await c.query(
    `insert into public.drug_reference_catalog (name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, source, source_ref)
     select * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::numeric[], $7::int[], $8::text[], $9::text[], $10::text[])`,
    [
      fresh.map((r) => r.name), fresh.map((r) => r.generic_name), fresh.map((r) => r.company), fresh.map((r) => r.category),
      fresh.map((r) => r.hsn_code), fresh.map((r) => r.gst_percent), fresh.map((r) => r.pack_size), fresh.map((r) => r.unit_label),
      fresh.map((r) => r.source), fresh.map((r) => r.source_ref),
    ],
  );
  await c.query("commit");
  console.log(`done: inserted ${fresh.length} rows.`);
  await c.end();
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
