-- A shared, read-only drug reference catalog — NOT store inventory. Distinct from
-- `medicines` (which is always one store's own stock, store_id not null) so that
-- reference/lookup data can never get inserted into, or confused with, any real
-- store's actual catalog. This is the correct fix for the earlier incident where
-- a seed script inserted synthetic "medicines" rows directly into a real store.
--
-- Deliberately starts EMPTY. No free, comprehensive, legally-clean bulk source was
-- found (see brain.md for the full evaluation: NPPA is authoritative but has no
-- scriptable download, the two large third-party datasets carry real licensing/
-- provenance risk). Ready to be populated later from a real, verified source.
create table if not exists public.drug_reference_catalog (
  id bigint generated always as identity primary key,
  name text not null,
  generic_name text,
  company text,
  category text,
  hsn_code text,
  gst_percent numeric(4,2),
  pack_size integer,
  unit_label text,
  source text not null default 'manual',
  source_ref text,
  created_at timestamptz not null default now()
);

create index if not exists idx_drug_reference_catalog_name on public.drug_reference_catalog (lower(name));

-- Trigram index so `ilike '%query%'` autocomplete search stays fast regardless of
-- how large this table eventually grows — a plain btree index can't be used for a
-- leading-wildcard LIKE, which is exactly what searchMasterCatalog needs.
create extension if not exists pg_trgm;
create index if not exists idx_drug_reference_catalog_name_trgm
  on public.drug_reference_catalog using gin (name gin_trgm_ops);

alter table public.drug_reference_catalog enable row level security;

-- Genuinely shared, non-tenant-specific reference data (drug names, HSN/GST
-- classification) — every authenticated user across every store can read it, same
-- trust level as a printed drug formulary. Never client-writable; only ever
-- populated via a migration or an admin-only server action using the service role.
create policy drug_reference_catalog_select on public.drug_reference_catalog
  for select
  to authenticated
  using (true);
