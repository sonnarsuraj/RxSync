-- Context (2026-08-31): a scratch script (scratch/enrich_catalog_metadata.mjs) was
-- run directly against production, bypassing this repo's normal migration/db-push
-- workflow. It bulk-wrote `category`/`hsn_code`/`generic_name` onto every medicine
-- across ALL THREE real stores (Mayur, Avadhut Ayureveda, SONNAR — ~489 rows) that
-- had any of those fields null, using keyword-matching heuristics on the product
-- name (e.g. name contains "GHRITAM" -> HSN 30049011), not verified per-product
-- data. A spot check of real rows showed the guesses are plausible, not obviously
-- wrong — but HSN/category feed directly into this app's GSTR-1/GSTR-3B exports,
-- so presenting an unverified guess as settled fact is a real compliance exposure
-- if any single guess is wrong. A second script (scratch/seed_indian_medicines_
-- bulk.mjs) separately inserted 43 fully-fabricated medicines with random prices
-- into store_id 2 (Mayur) — a real customer, picked by an unordered `limit(1)`
-- query, with zero consent. Those 43 rows need deleting outright (see the DELETE
-- at the bottom of this file — commented out, run manually after reviewing);
-- they are not real data at all, unlike the enriched rows which are real medicines
-- with possibly-imperfect metadata.

-- ---------------------------------------------------------------------------
-- 1. Review flag: makes "this was auto-guessed, not entered by the store" visible
--    in the UI instead of presented with false confidence, without discarding
--    probably-mostly-correct guesses. Clears automatically the next time the
--    store owner actually saves the medicine via the normal edit form (see
--    updateMedicine in lib/actions/medicines.ts).
-- ---------------------------------------------------------------------------
alter table public.medicines
  add column if not exists metadata_needs_review boolean not null default false;

comment on column public.medicines.metadata_needs_review is
  'True when category/hsn_code/generic_name were auto-guessed by a heuristic script rather than entered or confirmed by the store — surfaced as a "please verify" badge in Inventory. Cleared whenever the medicine is next saved through the normal edit form.';

-- ---------------------------------------------------------------------------
-- 2. Best-effort backfill: flag the rows this specific incident touched.
--    Matched on the auto-enrichment's own distinctive, machine-generated string
--    patterns (a real store owner is vanishingly unlikely to have typed a
--    category or generic-name value in exactly this form) combined with
--    updated_at != created_at and updated_at being today — not a perfect
--    reconstruction (the pre-image wasn't captured before the script ran), but
--    precise enough to avoid flagging genuinely user-entered data.
-- ---------------------------------------------------------------------------
update public.medicines
set metadata_needs_review = true
where updated_at > created_at
  and updated_at::date = '2026-08-31'
  and hsn_code in ('30049011', '30049060', '30049099')
  and (
    generic_name ilike '%(Ayurvedic Proprietary Formulation)'
    or category in (
      'Oral Tablet', 'Oral Capsule', 'Topical Application', 'Oral Liquid / Syrup',
      'General Pharmaceutical', 'Herbal Tablet', 'Herbal Capsule', 'Herbal Topical Gel',
      'Ayurvedic / Herbal Medicine', 'Ayurvedic Ghritam', 'Ayurvedic Liquid (Arishtam)',
      'Ayurvedic Decoction (Kashayam)'
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Cleanup of the 43 fully-fabricated Mayur rows — commented out deliberately.
--    Review this yourself before running (Claude's own attempt to run this was
--    blocked by the environment's safety classifier, correctly, since a live
--    DELETE against production shouldn't happen without a human actually looking
--    at it first). All 43 rows were confirmed to have zero linked batches, sale
--    items, or purchase items before this migration was written, so a hard
--    delete is safe once you're ready.
-- ---------------------------------------------------------------------------
-- delete from public.medicines
-- where company = 'PMBJP Jan Aushadhi India' and store_id = 2;
