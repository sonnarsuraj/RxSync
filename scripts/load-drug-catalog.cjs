/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Loads the shared drug_reference_catalog (lookup data for the Add Medicine form) from the
// junioralive/Indian-Medicine-Dataset CSV. It never touches `medicines` (store stock).
//
//   node scripts/load-drug-catalog.cjs <path-to-indian_medicine_data.csv>            dry run, prints stats only
//   node scripts/load-drug-catalog.cjs <path-to-indian_medicine_data.csv> --apply    inserts into SUPABASE_DB_URL
//
// Every inserted row has source = 'github:junioralive/Indian-Medicine-Dataset', so the whole import can be
// undone with: delete from public.drug_reference_catalog where source = 'github:junioralive/Indian-Medicine-Dataset';
// Re-running is safe: rows already present with the same source are skipped.
const fs = require("fs");
const path = require("path");

const SOURCE = "github:junioralive/Indian-Medicine-Dataset";
// Only these dataset types are medicines in the GST sense (HSN 3003/3004 => 5% since 22 Sep 2025).
// Anything else (supplements, devices, FMCG...) gets no HSN/GST so nobody assumes a rate for it.
const MEDICINE_TYPES = new Set(["allopathy", "ayurvedic", "homeopathy", "homoeopathy", "unani", "siddha"]);
const MEASURES = new Set(["ml", "l", "litre", "liter", "gm", "g", "mg", "kg", "mcg", "iu", "cm", "mm"]);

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
const singular = (w) => w.toLowerCase().replace(/(ies)$/, "y").replace(/s$/, "");

// "strip of 10 tablets" -> 10 / tablet ; "bottle of 100 ml Syrup" -> 1 / bottle ; "tube of 20 gm Cream" -> 1 / tube
function parsePack(label) {
  const m = clean(label).match(/^([a-z ]+?)\s+of\s+(\d+(?:\.\d+)?)\s*(.*)$/i);
  if (!m) return { pack: 1, unit: "unit" };
  const container = singular(m[1].split(" ").pop());
  const count = Number(m[2]);
  const first = (m[3].split(" ")[0] || "").toLowerCase();
  if (!first || MEASURES.has(first) || !Number.isInteger(count) || count < 1 || count > 10000) {
    return { pack: 1, unit: container || "unit" };
  }
  return { pack: count, unit: singular(first) || container || "unit" };
}

function toRow(cols) {
  const [id, name, , discontinued, manufacturer, type, packLabel, comp1, comp2] = cols;
  if (!clean(name) || String(discontinued).toUpperCase() === "TRUE") return null;
  const t = clean(type).toLowerCase();
  const isMedicine = MEDICINE_TYPES.has(t);
  const { pack, unit } = parsePack(packLabel);
  const generic = [clean(comp1), clean(comp2)].filter(Boolean).join(" + ") || null;
  return {
    name: clean(name).slice(0, 200),
    generic_name: generic ? generic.slice(0, 300) : null,
    company: clean(manufacturer) ? clean(manufacturer).slice(0, 200) : null,
    category: t || null,
    hsn_code: isMedicine ? "3004" : null,
    gst_percent: isMedicine ? 5 : null,
    pack_size: pack,
    unit_label: unit,
    source: SOURCE,
    source_ref: clean(id),
  };
}

(async () => {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) { console.error("usage: node scripts/load-drug-catalog.cjs <csv> [--apply]"); process.exit(1); }
  const text = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  const all = parseCsv(text);
  const header = all.shift();
  console.log("columns:", header.join(" | "), "| raw rows:", all.length);

  const seen = new Set();
  const rows = [];
  let skipped = 0, dupes = 0, malformed = 0;
  const types = {};
  for (const cols of all) {
    // More fields than the header means an unquoted comma shifted the columns: skip it rather than load garbage.
    if (cols.length > header.length) { malformed++; continue; }
    const r = toRow(cols);
    if (!r) { skipped++; continue; }
    const key = `${r.name.toLowerCase()}|${(r.company || "").toLowerCase()}`;
    if (seen.has(key)) { dupes++; continue; }
    seen.add(key);
    types[r.category || "?"] = (types[r.category || "?"] || 0) + 1;
    rows.push(r);
  }
  console.log("to insert:", rows.length, "| discontinued/blank skipped:", skipped, "| duplicate name+company skipped:", dupes, "| malformed (extra columns) skipped:", malformed);
  console.log("by type:", JSON.stringify(types));
  console.log("sample:", JSON.stringify(rows.slice(0, 3), null, 1));
  if (!apply) { console.log("DRY RUN - nothing written. Add --apply to insert."); return; }

  const env = {};
  const envPath = path.join(__dirname, "..", ".env");
  for (const l of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  const { Client } = require(path.join(__dirname, "..", "node_modules", "pg"));
  const c = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const existing = await c.query("select count(*)::int n from public.drug_reference_catalog where source = $1", [SOURCE]);
  if (existing.rows[0].n > 0) {
    console.log(`Already ${existing.rows[0].n} rows from this source. Delete them first if you want to reload. Nothing written.`);
    await c.end();
    return;
  }
  await c.query("begin");
  const BATCH = 2000;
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
    process.stdout.write(`\rinserted ${Math.min(i + BATCH, rows.length)}/${rows.length}`);
  }
  await c.query("commit");
  console.log("\ndone.");
  await c.end();
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
