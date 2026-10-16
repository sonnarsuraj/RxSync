/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Loads the Tata 1mg A-Z medicine export into the shared drug_reference_catalog (the lookup behind the
// Add Medicine form for every store).
//
//   node scripts/load-1mg-catalog.cjs                         dry run: statistics + samples, writes nothing
//   node scripts/load-1mg-catalog.cjs --apply                 inserts into SUPABASE_DB_URL (.env)
//   node scripts/load-1mg-catalog.cjs --apply --store-id=239  ALSO creates the products as zero-stock medicines
//                                                             in that one store (public.stores.id is a number, not a UUID)
//   node scripts/load-1mg-catalog.cjs --file=path/to/other.md use a different export
//
// Every catalog row carries source = 'web:1mg-all-medicines', so the load can be undone with:
//   delete from public.drug_reference_catalog where source = 'web:1mg-all-medicines';
// Rows whose normalised name + company already exist in the catalog are skipped, so re-running is safe.
// Store stock rows (--store-id) are skipped when that store already has a medicine with the same name.
const fs = require("fs");
const path = require("path");

const SOURCE = "web:1mg-all-medicines";
const CHUNK = 400;
const MEASURES = new Set(["ml", "l", "litre", "liter", "gm", "g", "mg", "kg", "mcg", "iu", "cm", "mm", "units", "dose", "doses"]);

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const arg = (name) => (argv.find((a) => a.startsWith(`--${name}=`)) || "").split("=").slice(1).join("=") || null;
const file = arg("file") || path.join(__dirname, "data", "1mg-medicines-a-to-z.md");
const storeIdArg = arg("store-id");
if (storeIdArg !== null && !/^\d+$/.test(storeIdArg)) {
  console.error(`--store-id must be the numeric id from public.stores (got "${storeIdArg}"). Store ids are bigints, not UUIDs.`);
  process.exit(1);
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };
function decode(s) {
  return s
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
// Collapse whitespace, drop markdown emphasis / code ticks, unescape "\|".
const clean = (s) => decode((s ?? "").replace(/\\\|/g, "|").replace(/\*\*|`/g, "")).replace(/\s+/g, " ").trim();
const singular = (w) => w.toLowerCase().replace(/(ies)$/, "y").replace(/s$/, "");

// "strip of 10 tablets" -> 10 tablet ; "vial of 1 Injection" -> 1 vial ; "bottle of 100 ml Syrup" -> 1 bottle ;
// "prefilled syringe of 0.4 ml Injection" -> 1 syringe
function parsePack(label) {
  const m = clean(label).match(/^([a-z][a-z ]*?)\s+of\s+(\d+(?:\.\d+)?)\s*(.*)$/i);
  if (!m) return { pack: 1, unit: "unit" };
  const container = singular(m[1].split(" ").pop());
  const count = Number(m[2]);
  const words = m[3].split(" ").filter(Boolean).map((w) => w.toLowerCase());
  const first = words[0] || "";
  if (!first || MEASURES.has(first) || !Number.isInteger(count) || count < 1 || count > 10000) {
    return { pack: 1, unit: normUnit(container || "unit") };
  }
  // "10 soft gelatin capsules" / "10 oral disintegrating tablets": the counted thing is the LAST word, the rest are adjectives.
  const KNOWN = ["tablet", "capsule", "sachet", "ampoule", "vial", "bottle", "tube", "syringe", "respule", "inhaler", "cartridge", "lozenge", "patch", "suppository", "sachet", "gummy", "softgel"];
  const known = words.map(singular).find((w) => KNOWN.includes(w));
  const counted = known || singular(words[words.length - 1]);
  return { pack: count, unit: normUnit(counted || container || "unit") };
}

// Words 1mg uses after "of N" that are a form rather than a counting unit.
const UNIT_ALIASES = { injection: "vial", soft: "capsule", softgel: "capsule", captab: "tablet", solution: "bottle", suspension: "bottle", infusion: "bottle", packet: "sachet", respule: "respule" };
const normUnit = (u) => UNIT_ALIASES[u] || u;

// Split a markdown table row on pipes that are not escaped as "\|".
function splitRow(line) {
  const cells = line.split(/(?<!\\)\|/).map((c) => c.trim());
  if (cells[0] === "") cells.shift();
  if (cells[cells.length - 1] === "") cells.pop();
  return cells;
}

function parseFile(text) {
  const out = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!/^\|\s*\d+\s*\|/.test(line)) continue;
    const c = splitRow(line);
    if (c.length < 8) { skipped++; continue; }
    // The link is the last cell and the price the one before it; any extra cells come from an unescaped pipe
    // inside the product name, so anything between the Rx column and the pack column belongs to the name.
    const link = c[c.length - 1];
    const priceCell = c[c.length - 2];
    const composition = c[c.length - 3];
    const manufacturer = c[c.length - 4];
    const pack = c[c.length - 5];
    const rx = c[c.length - 6];
    const name = c.slice(1, c.length - 6).join(" | ");
    const nm = clean(name);
    if (!nm) { skipped++; continue; }
    const url = (link.match(/\((https?:[^)\s]+)\)/) || [])[1] || null;
    const price = Number((priceCell.match(/[\d.]+/) || [""])[0]);
    out.push({
      name: nm.slice(0, 200),
      rx: /rx/i.test(rx) && !/otc/i.test(rx),
      pack: clean(pack),
      company: clean(manufacturer) || null,
      composition: clean(composition) || null,
      price: Number.isFinite(price) && price > 0 ? price : null,
      url,
    });
  }
  return { rows: out, skipped };
}

function toCatalogRow(r) {
  const { pack, unit } = parsePack(r.pack);
  const ayush = /ayurved|homeo|unani|siddha|himalaya|dabur|baidyanath|zandu|charak|patanjali/i.test(`${r.company ?? ""} ${r.name}`);
  const slug = r.url ? r.url.replace(/^https?:\/\/(www\.)?1mg\.com\/(drugs\/)?/, "").replace(/\/+$/, "") : null;
  return {
    name: r.name,
    generic_name: r.composition ? r.composition.slice(0, 300) : null,
    company: r.company ? r.company.slice(0, 200) : null,
    category: ayush ? "ayurvedic" : "allopathy",
    // Medicines are 5% GST (HSN 3004) since 22 Sep 2025, the same convention as the other catalog loaders.
    hsn_code: "3004",
    gst_percent: 5,
    pack_size: pack,
    unit_label: unit,
    source: SOURCE,
    source_ref: (r.url || slug || "").slice(0, 300) || null,
    _rx: r.rx,
    _mrp: r.price,
  };
}

function loadEnv() {
  const env = {};
  for (const l of fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8").split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
  return env;
}

(async () => {
  const text = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  const { rows: parsed, skipped } = parseFile(text);

  const seen = new Set();
  const rows = [];
  let dupes = 0;
  for (const p of parsed) {
    const r = toCatalogRow(p);
    const key = `${r.name.toLowerCase().replace(/[^a-z0-9]+/g, "")}|${(r.company || "").toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
    if (seen.has(key)) { dupes++; continue; }
    seen.add(key);
    rows.push(r);
  }
  const rx = rows.filter((r) => r._rx).length;
  console.log(`file: ${path.relative(process.cwd(), file)}`);
  console.log(`table rows parsed: ${parsed.length} | unusable lines: ${skipped} | duplicate name+company inside file: ${dupes} | unique: ${rows.length}`);
  console.log(`prescription-only: ${rx} | OTC: ${rows.length - rx} | with MRP: ${rows.filter((r) => r._mrp).length}`);

  const env = loadEnv();
  const { Client } = require(path.join(__dirname, "..", "node_modules", "pg"));
  const c = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // Same normalisation the catalog's own index uses (rx_catalog_key), computed by the database so both sides agree.
  const fresh = [];
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const res = await c.query(
      `select t.i::int - 1 as idx,
              exists (select 1 from public.drug_reference_catalog d
                      where public.rx_catalog_key(d.name) = public.rx_catalog_key(t.n)
                        and public.rx_catalog_key(d.company) is not distinct from public.rx_catalog_key(t.c)) as present
         from unnest($1::text[], $2::text[]) with ordinality as t(n, c, i)`,
      [chunk.map((r) => r.name), chunk.map((r) => r.company)],
    );
    for (const row of res.rows) if (!row.present) fresh.push(chunk[row.idx]);
  }
  const already = await c.query("select count(*)::int n from public.drug_reference_catalog where source = $1", [SOURCE]);
  console.log(`already in catalog (same name + company): ${rows.length - fresh.length} | previously loaded from this source: ${already.rows[0].n} | to insert: ${fresh.length}`);
  const strip = ({ _rx, _mrp, ...r }) => r;
  console.log("sample:", JSON.stringify(fresh.slice(0, 4).map(strip), null, 1));
  const units = {};
  for (const r of fresh) units[r.unit_label] = (units[r.unit_label] || 0) + 1;
  console.log("units:", JSON.stringify(Object.fromEntries(Object.entries(units).sort((a, b) => b[1] - a[1]).slice(0, 12))));

  let storeId = null;
  if (storeIdArg !== null) {
    const s = await c.query("select id, name from public.stores where id = $1", [storeIdArg]);
    if (s.rowCount === 0) { console.error(`No store with id ${storeIdArg}.`); await c.end(); process.exit(1); }
    storeId = Number(storeIdArg);
    const have = await c.query("select lower(name) n from public.medicines where store_id = $1", [storeId]);
    const haveSet = new Set(have.rows.map((r) => r.n));
    const stock = rows.filter((r) => !haveSet.has(r.name.toLowerCase()));
    console.log(`store ${storeId} (${s.rows[0].name}): ${have.rowCount} medicines today | would add ${stock.length} zero-stock medicines (${rows.length - stock.length} already there by name)`);
  }

  if (!apply) { console.log("DRY RUN - nothing written. Add --apply to insert."); await c.end(); return; }

  if (already.rows[0].n > 0) {
    console.log(`Catalog rows from ${SOURCE} already exist; skipping the catalog insert (delete them first to reload).`);
  } else {
    await c.query("begin");
    try {
      for (let i = 0; i < fresh.length; i += CHUNK) {
        const ch = fresh.slice(i, i + CHUNK);
        await c.query(
          `insert into public.drug_reference_catalog (name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, source, source_ref)
           select * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::numeric[], $7::int[], $8::text[], $9::text[], $10::text[])`,
          [
            ch.map((r) => r.name), ch.map((r) => r.generic_name), ch.map((r) => r.company), ch.map((r) => r.category),
            ch.map((r) => r.hsn_code), ch.map((r) => r.gst_percent), ch.map((r) => r.pack_size), ch.map((r) => r.unit_label),
            ch.map((r) => r.source), ch.map((r) => r.source_ref),
          ],
        );
        process.stdout.write(`\rcatalog: inserted ${Math.min(i + CHUNK, fresh.length)}/${fresh.length}`);
      }
      await c.query("commit");
      console.log("\ncatalog: done.");
    } catch (e) {
      await c.query("rollback");
      throw e;
    }
  }

  if (storeId !== null) {
    const have = await c.query("select lower(name) n from public.medicines where store_id = $1", [storeId]);
    const haveSet = new Set(have.rows.map((r) => r.n));
    const stock = rows.filter((r) => !haveSet.has(r.name.toLowerCase()));
    await c.query("begin");
    try {
      for (let i = 0; i < stock.length; i += CHUNK) {
        const ch = stock.slice(i, i + CHUNK);
        // selling_price is the 1mg MRP per pack divided by units per pack (a per-unit price), and every row is flagged
        // metadata_needs_review so the store confirms price/GST before selling. No batches are created: stock stays 0.
        await c.query(
          `insert into public.medicines (store_id, name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, selling_price, prescription_required, metadata_needs_review)
           select $1, * from unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::int[], $9::text[], $10::numeric[], $11::boolean[], $12::boolean[])`,
          [
            storeId,
            ch.map((r) => r.name), ch.map((r) => r.generic_name), ch.map((r) => r.company), ch.map((r) => r.category),
            ch.map((r) => r.hsn_code), ch.map((r) => r.gst_percent), ch.map((r) => r.pack_size), ch.map((r) => r.unit_label),
            ch.map((r) => (r._mrp ? Math.round((r._mrp / r.pack_size) * 100) / 100 : 0)),
            ch.map((r) => r._rx), ch.map(() => true),
          ],
        );
        process.stdout.write(`\rstore ${storeId}: inserted ${Math.min(i + CHUNK, stock.length)}/${stock.length}`);
      }
      await c.query("commit");
      console.log(`\nstore ${storeId}: done (${stock.length} medicines, zero stock).`);
    } catch (e) {
      await c.query("rollback");
      throw e;
    }
  }
  await c.end();
})().catch((e) => { console.error("ERROR", e.message); process.exit(1); });
