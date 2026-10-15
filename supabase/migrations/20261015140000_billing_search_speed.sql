-- Billing search speed at scale.
-- 1. Trigram indexes: the counter search is `name/generic_name/barcode ILIKE '%term%'`, which a normal
--    index can't serve (every search scanned the whole medicines table). GIN trigram indexes make it an
--    index lookup, so it stays fast with tens of thousands of medicines per store. pg_trgm already exists
--    (20260831190000_drug_reference_catalog.sql); `if not exists` keeps this safe to re-run.
create extension if not exists pg_trgm;

create index if not exists medicines_name_trgm_idx
  on public.medicines using gin (name gin_trgm_ops);
create index if not exists medicines_generic_name_trgm_idx
  on public.medicines using gin (generic_name gin_trgm_ops);
create index if not exists medicines_barcode_trgm_idx
  on public.medicines using gin (barcode gin_trgm_ops);

-- 2. Best sellers computed in the database. The browser used to download up to 3,000 bill lines of the
--    last 30 days and count them itself before it could even draw the dropdown; this returns just 12 ids.
--    SECURITY INVOKER: row-level security still applies, and the store filter is explicit.
create index if not exists sales_store_date_idx
  on public.sales (store_id, sale_date desc);

create or replace function public.top_selling_medicine_ids(
  p_store_id bigint,
  p_days integer default 30,
  p_limit integer default 12
)
returns setof bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select si.medicine_id
  from public.sale_items si
  join public.sales s on s.id = si.sale_id
  where s.store_id = p_store_id
    and s.status = 'completed'
    and s.sale_date >= now() - make_interval(days => greatest(p_days, 1))
  group by si.medicine_id
  order by count(*) desc, si.medicine_id
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.top_selling_medicine_ids(bigint, integer, integer) from public, anon;
grant execute on function public.top_selling_medicine_ids(bigint, integer, integer) to authenticated;
