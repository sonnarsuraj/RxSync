-- Community additions to the shared drug catalog.
--
-- A store that adds a medicine the catalog doesn't have contributes its IDENTITY only (name, company, generic
-- name, category, pack size, unit). Never the store, price, stock, batch or GST. When two DIFFERENT stores add the
-- same medicine (name + company, ignoring case, spacing and punctuation) it is published into
-- drug_reference_catalog with source = 'community', ranked below the verified rows, and an admin can hide it.
--
-- Idempotent: safe to run more than once.

-- 1. Catalog: hide switch + how many stores added it.
alter table public.drug_reference_catalog
  add column if not exists hidden boolean not null default false,
  add column if not exists store_count integer not null default 0;

-- 2. Matching key: lower-case letters/digits only, so "Dolo-650 Tablet", "dolo 650 tablet" and "DOLO650TABLET" match.
create or replace function public.rx_catalog_key(t text)
returns text
language sql
immutable
parallel safe
as $$ select regexp_replace(lower(coalesce(t, '')), '[^[:alnum:]]+', '', 'g') $$;

create index if not exists drug_reference_catalog_key_idx
  on public.drug_reference_catalog (public.rx_catalog_key(name), public.rx_catalog_key(company));

-- 3. Raw submissions, one row per (store, medicine). Server-only: no policies, so no store can read another's.
create table if not exists public.catalog_submissions (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  name text not null,
  name_key text not null,
  company text,
  company_key text not null default '',
  generic_name text,
  category text,
  pack_size integer,
  unit_label text,
  created_at timestamptz not null default now(),
  constraint catalog_submissions_store_medicine_key unique (store_id, name_key, company_key)
);

create index if not exists catalog_submissions_key_idx on public.catalog_submissions (name_key, company_key);
create index if not exists catalog_submissions_store_day_idx on public.catalog_submissions (store_id, created_at);

alter table public.catalog_submissions enable row level security;
revoke all on public.catalog_submissions from anon, authenticated;

-- 4. Stores never see hidden catalog rows.
drop policy if exists drug_reference_catalog_select on public.drug_reference_catalog;
create policy drug_reference_catalog_select on public.drug_reference_catalog
  for select
  to authenticated
  using (hidden = false);

-- 5. The only writer: records a store's medicines and publishes on the second distinct store.
--    Called by the server (service role) with the caller's store id taken from their profile, never from the browser.
create or replace function public.submit_catalog_candidates(p_store_id bigint, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_name text;
  v_company text;
  v_generic text;
  v_category text;
  v_unit text;
  v_pack integer;
  v_name_key text;
  v_company_key text;
  v_inserted integer;
  v_stores integer;
  v_today integer;
  v_budget integer;
  v_published integer := 0;
  v_existing_id bigint;
  v_existing_source text;
begin
  if p_store_id is null or p_items is null or jsonb_typeof(p_items) <> 'array' then
    return 0;
  end if;
  if not exists (select 1 from public.stores where id = p_store_id) then
    return 0;
  end if;

  -- At most 1000 new submissions per store per day (a bulk import of a whole catalog still fits).
  select count(*) into v_today
  from public.catalog_submissions
  where store_id = p_store_id and created_at > now() - interval '1 day';
  v_budget := 1000 - v_today;

  for v_item in select e from jsonb_array_elements(p_items) as e limit 500 loop
    exit when v_budget <= 0;

    v_name := btrim(regexp_replace(coalesce(v_item->>'name', ''), '[[:space:]]+', ' ', 'g'));
    -- A real name: 2-200 chars, has a letter (not a barcode or number), no markup or control characters.
    if char_length(v_name) < 2 or char_length(v_name) > 200
       or v_name !~ '[[:alpha:]]' or v_name ~ '[<>[:cntrl:]]' then
      continue;
    end if;

    v_company := nullif(btrim(regexp_replace(coalesce(v_item->>'company', ''), '[[:space:]]+', ' ', 'g')), '');
    if v_company is not null and (char_length(v_company) > 200 or v_company ~ '[<>[:cntrl:]]') then
      v_company := null;
    end if;
    v_generic := nullif(btrim(regexp_replace(coalesce(v_item->>'generic_name', ''), '[[:space:]]+', ' ', 'g')), '');
    if v_generic is not null and (char_length(v_generic) > 300 or v_generic ~ '[<>[:cntrl:]]') then
      v_generic := null;
    end if;
    v_category := nullif(btrim(coalesce(v_item->>'category', '')), '');
    if v_category is not null and (char_length(v_category) > 80 or v_category ~ '[<>[:cntrl:]]') then
      v_category := null;
    end if;
    v_unit := nullif(btrim(coalesce(v_item->>'unit_label', '')), '');
    if v_unit is null or char_length(v_unit) > 30 or v_unit ~ '[<>[:cntrl:]]' then
      v_unit := 'unit';
    end if;
    begin
      v_pack := (v_item->>'pack_size')::integer;
    exception when others then
      v_pack := null;
    end;
    if v_pack is null or v_pack < 1 or v_pack > 100000 then
      v_pack := 1;
    end if;

    v_name_key := public.rx_catalog_key(v_name);
    v_company_key := public.rx_catalog_key(v_company);
    if char_length(v_name_key) < 2 then
      continue;
    end if;

    insert into public.catalog_submissions
      (store_id, name, name_key, company, company_key, generic_name, category, pack_size, unit_label)
    values
      (p_store_id, v_name, v_name_key, v_company, v_company_key, v_generic, v_category, v_pack, v_unit)
    on conflict (store_id, name_key, company_key) do nothing;
    get diagnostics v_inserted = row_count;
    if v_inserted = 0 then
      continue; -- this store already told us about it
    end if;
    v_budget := v_budget - 1;

    -- Two stores adding the same medicine at the same moment must publish it once, not twice.
    perform pg_advisory_xact_lock(hashtextextended(v_name_key || '|' || v_company_key, 0));

    select count(distinct store_id) into v_stores
    from public.catalog_submissions
    where name_key = v_name_key and company_key = v_company_key;

    -- Already in the catalog? Match the name, and the company unless either side has none.
    select id, source into v_existing_id, v_existing_source
    from public.drug_reference_catalog
    where public.rx_catalog_key(name) = v_name_key
      and (public.rx_catalog_key(company) = v_company_key
           or v_company_key = ''
           or public.rx_catalog_key(company) = '')
    order by (source = 'community'), id
    limit 1;

    if v_existing_id is not null then
      if v_existing_source = 'community' then
        update public.drug_reference_catalog set store_count = v_stores where id = v_existing_id;
      end if;
      continue; -- never overwrite or duplicate an existing row (hidden ones stay hidden)
    end if;

    if v_stores >= 2 then
      insert into public.drug_reference_catalog
        (name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, source, source_ref, store_count)
      select s.name, s.generic_name, s.company, s.category, null, null, s.pack_size, s.unit_label, 'community', null, v_stores
      from public.catalog_submissions s
      where s.name_key = v_name_key and s.company_key = v_company_key
      order by s.created_at, s.id
      limit 1;
      v_published := v_published + 1;
    end if;
  end loop;

  return v_published;
end;
$$;

revoke all on function public.submit_catalog_candidates(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.submit_catalog_candidates(bigint, jsonb) to service_role;
