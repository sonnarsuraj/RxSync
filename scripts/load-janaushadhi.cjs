/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Loads the official PMBI Jan Aushadhi product list (downloaded from janaushadhi.gov.in > Product List, CSV)
// into the shared drug_reference_catalog. Never touches `medicines` (store stock).
//
//   node scripts/load-janaushadhi.cjs "<path to Product List ... .csv>"            dry run, prints stats only
//   node scripts/load-janaushadhi.cjs "<path to Product List ... .csv>" --apply    inserts into SUPABASE_DB_URL
//
// Every row gets source = 'pmbi:janaushadhi' so it can be removed on its own:
//   delete from public.drug_reference_catalog where source = 'pmbi:janaushadhi';
// Refuses to run twice (if that source already has rows). Columns expected:
//   "Sr No","Drug Code","Generic Name","Unit Size","MRP","Group Name"
const fs = require("fs");
const path = require("path");

const SOURCE = "pmbi:janaushadhi";
const COMPANY = "PMBI (Jan Aushadhi)";

// Therapeutic groups where HSN 3004 / 5% GST is the standard rule (medicaments). Anything else (surgical items,
// nutraceuticals, supplements, face wash, shampoo, sanitiser, devices...) gets NO HSN/GST so nobody assumes a rate:
// those can be 12/18% or nil and the owner must choose.
const MEDICINE_GROUPS = new Set([
  "analgesic/antipyretic/anti-inflammatory", "central nervous system (cns)", "antibiotics", "anti-viral", "anti-diabetic",
  "dermatology/topical/external", "gastrointestinal (git)", "cardiovascular system (cvs)", "respiratory", "anti-histaminic",
  "oncology", "anti-malarial", "anti-fungal", "anthelmintic", "anti-emetic", "gynaecology", "steroids & hormones",
  "anti-thyroid", "diuretic", "anticoagulant", "coagulants", "opthalmic/otic", "ortho", "urology", "immunosuppressant",
  "hepato-protective", "anti-retroviral", "anti-t.b", "anaesthetics", "vaccines", "anti-rabies", "burn relief", "electrolytes",
  "enzyme preparation", "stomatologicals", "antiseptic/disinfectants", "nephrology", "altitude sickness", "anti-alcoholism",
  "anti-migraine", "anti-diuretic", "antidote", "iron-chelating agents", "erythropoiesis", "immunostimulator",
  "weight management", "smoking cessation", "covid-19", "hemorrhoids & anal fissures", "anti-viral",
]);
// Even inside those groups these names are not medicaments.
const NOT_MEDICINE_NAME = /(hand sanitizer|sanitiser|surgical spirit|isopropyl alcohol|water for injection|shampoo|face ?wash|soap|toothpaste|mouth ?wash|mouthwash|moisturising|footcare|mosquito|throat spray|lotion ip\b.*calamine)/i;

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();

// "10's" => 10 / by dosage form from the name ; "100 ml", "15 g", "Vial & Wfi" => 1 / pack-ish unit
function parsePackAndUnit(unitSize, name) {
  const n = name.toLowerCase();
  const m = clean(unitSize).match(/^(\d+)\s*['’`]?s\b/i);
  if (m) {
    const count = Number(m[1]);
    let unit = "unit";
    if (/\btablets?\b|\btab\b/.test(n)) unit = "tablet";
    else if (/\bcapsules?\b|\bcapulses\b/.test(n)) unit = "capsule";
    else if (/\bsachet\b/.test(n)) unit = "sachet";
    else if (/\bstrips?\b/.test(n)) unit = "strip";
    else if (/\bpair\b/i.test(unitSize)) unit = "pair";
    return { pack: count >= 1 && count <= 10000 ? count : 1, unit };
  }
  const u = clean(unitSize).toLowerCase();
  if (/vial/.test(u)) return { pack: 1, unit: "vial" };
  if (/ampoule|amp\b/.test(u)) return { pack: 1, unit: "ampoule" };
  if (/tube|lami/.test(u) || /\b(cream|ointment|gel)\b/.test(n)) return { pack: 1, unit: "tube" };
  if (/\bml\b|bottle|syrup|suspension|drops/.test(u) || /\b(syrup|suspension|solution|drops|lotion)\b/.test(n)) return { pack: 1, unit: "bottle" };
  if (/inhal|mdi|\bmd\b|rotacap/.test(u) || /(inhaler|inhalation|rotacaps)/.test(n)) return { pack: 1, unit: "inhaler" };
  if (/^pair\b/.test(u)) return { pack: 1, unit: "pair" };
  return { pack: 1, unit: "unit" };
}

function toRow(cols) {
  const [, code, genericName, unitSize, , group] = cols;
  const name = clean(genericName);
  if (!name) return null;
  const g = clean(group).toLowerCase();
  const isMedicine = MEDICINE_GROUPS.has(g) && !NOT_MEDICINE_NAME.test(name);
  const { pack, unit } = parsePackAndUnit(unitSize, name);
  return {
    name: name.slice(0, 200),
    generic_name: name.slice(0, 300),
    company: COMPANY,
    category: clean(group) || null,
    hsn_code: isMedicine ? "3004" : null,
    gst_percent: isMedicine ? 5 : null,
    pack_size: pack,
    unit_label: unit,
    source: SOURCE,
    source_ref: clean(code),
  };
}

(async () => {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) { console.error('usage: node scripts/load-janaushadhi.cjs "<csv>" [--apply]'); process.exit(1); }
  const all = parseCsv(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  const header = all.shift();
  console.log("columns:", header.join(" | "), "| raw rows:", all.length);

  const seen = new Set();
  const rows = [];
  let dupes = 0, malformed = 0;
  for (const cols of all) {
    if (cols.length > header.length) { malformed++; continue; } // unquoted comma shifted the columns
    const r = toRow(cols);
    if (!r) continue;
    const key = `${r.name.toLowerCase()}|${r.source_ref}`;
    if (seen.has(key)) { dupes++; continue; }
    seen.add(key);
    rows.push(r);
  }
  const withGst = rows.filter((r) => r.hsn_code).length;
  console.log("to insert:", rows.length, "| with HSN 3004 / 5%:", withGst, "| left for the owner to decide:", rows.length - withGst, "| duplicates skipped:", dupes, "| malformed rows skipped:", malformed);
  const byGroup = {};
  for (const r of rows) byGroup[r.category || "?"] = (byGroup[r.category || "?"] || 0) + 1;
  console.log("by group:", JSON.stringify(byGroup));
  console.log("sample:", JSON.stringify([rows[1], rows[20], rows[rows.length - 1]], null, 1));
  if (!apply) { console.log("DRY RUN - nothing written. Add --apply to insert."); return; }

  const env = {};
  for (const l of fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8").split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  const { Client } = require(path.join(__dirname, "..", "node_modules", "pg"));
  const c = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const existing = await c.query("select count(*)::int n from public.drug_reference_catalog where source = $1", [SOURCE]);
  if (existing.rows[0].n > 0) {
    console.log(`Already ${existing.rows[0].n} rows from this source. Delete them first to reload. Nothing written.`);
    await c.end();
    return;
  }
  await c.query("begin");
  const BATCH = 1000;
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    await c.query(
      `insert into public.drug_reference_catalog (name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, source, source_ref)
       select * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::numeric[], $7::int[], $8::text[], $9::text[], $10::text[])`,
      [
        chunk.map((r) => r.name), chunk.map((r) => r.generic_name), chunk.map((r) => r.company), chunk.map((r) => r.category),
        chunk.map((r) => r.hsn_code), chunk.map((r) => r.gst_percent), chunk.map((r) => r.pack_size), chunk.map((r) => r.unit_label),
        chunk.map((r) => r.source), chunk.map((r) => r.source_ref),
      ],
    );
  }
  await c.query("commit");
  console.log("done. inserted", rows.length);
  await c.end();
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
