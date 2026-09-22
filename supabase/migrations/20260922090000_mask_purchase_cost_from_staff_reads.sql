-- RX-006 (external QA review, 2026-09-22): purchases/purchase_items/
-- medicine_batches SELECT policies are scoped only by store_id — any
-- authenticated store member, including 'staff', can read
-- medicine_batches.purchase_price (wholesale cost) directly via a raw
-- Supabase query, even though the Purchases/Reports/Gross-Profit pages that
-- display it are already hidden from 'staff' in the UI. Writes were already
-- correctly role-gated (20260807130000_harden_purchase_rpcs_role_check.sql)
-- — this closes the equivalent read-side gap.
--
-- Column-level GRANT/REVOKE can't differentiate app roles here (owner,
-- pharmacist, accountant, and staff are all the same Postgres `authenticated`
-- role — the app role is a profiles.role column value, not a distinct
-- Postgres role), so this uses the standard Postgres pattern for
-- per-caller column masking instead: a security_invoker view with a CASE
-- expression on the sensitive column. security_invoker=true means this view
-- still enforces medicine_batches' own RLS for row-level store isolation —
-- it only adds column masking on top, nothing about row visibility changes.
--
-- Deliberately NOT a table split (moving purchase_price to its own
-- RLS-scoped table) — that would need migrating existing data and touching
-- create_purchase/update_purchase/adjust_stock (all of which only WRITE
-- purchase_price and are unaffected by this read-side fix), a much larger
-- change for the same real-world protection. This can be upgraded to a full
-- split later if ever needed; not required to close the actual gap found.

-- Same pattern as private.can_edit_inventory() right above it in
-- 20260713125109 — stays callable by `authenticated` (needed: the view
-- below invokes it as the querying user under security_invoker), and is
-- kept off the public Data API purely by living in the non-exposed
-- `private` schema, not by an explicit revoke.
create or replace function private.can_view_purchase_cost()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('owner', 'pharmacist', 'accountant')
  );
$$;

create view public.v_medicine_batches
with (security_invoker = true)
as
select
  id,
  store_id,
  medicine_id,
  batch_no,
  expiry_date,
  quantity_on_hand,
  case when (select private.can_view_purchase_cost()) or (select private.is_platform_admin())
    then purchase_price
    else null
  end as purchase_price,
  received_at,
  created_at,
  updated_at,
  mrp
from public.medicine_batches;

comment on view public.v_medicine_batches is
  'medicine_batches with purchase_price masked to null for roles other than owner/pharmacist/accountant/platform_admin — RX-006 fix, see migration header. Use this view (not the base table) for any query that selects purchase_price.';

grant select on public.v_medicine_batches to authenticated;
