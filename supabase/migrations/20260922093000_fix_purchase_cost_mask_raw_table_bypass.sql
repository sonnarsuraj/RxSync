-- Follow-up to 20260922090000: verified live (not just assumed) that the
-- masking view alone was insufficient — medicine_batches has a blanket
-- table-level `GRANT SELECT` to `authenticated` from the original schema
-- setup, and a column-level REVOKE does NOT override a separate table-level
-- grant that already covers that column (tested directly: revoking
-- SELECT(purchase_price) had zero effect while the table-level grant
-- remained). So the original view closed the gap for this app's own code
-- (now reading through it) but NOT the actual raw-API bypass RX-006 was
-- about — a 'staff' session could still `GET .../medicine_batches?select=
-- purchase_price` directly and get the real value.
--
-- Real fix: revoke the blanket table-level SELECT and re-grant column-level
-- SELECT on every column except purchase_price. This means the view can no
-- longer be security_invoker=true (a security_invoker view requires the
-- INVOKER to hold their own privilege on every column it reads — since all
-- app roles share the single `authenticated` Postgres role, revoking
-- purchase_price from `authenticated` would break the view for literally
-- everyone, owner included, not just staff). Switched to a definer-style
-- view (the pre-PG15 default, omit security_invoker) — runs as the view
-- owner, so it can still read purchase_price internally regardless of the
-- column-level revoke, and the masking CASE (private.can_view_purchase_cost())
-- still evaluates against the real calling user via auth.uid(), unaffected
-- by definer vs invoker. Bypassing RLS this way means the view must
-- manually replicate store isolation instead of relying on the base table's
-- policy — added explicitly in the WHERE clause, same pattern every other
-- SECURITY DEFINER function in this schema already uses.

revoke select on public.medicine_batches from authenticated;
grant select (
  id, store_id, medicine_id, batch_no, expiry_date, quantity_on_hand,
  received_at, created_at, updated_at, mrp
) on public.medicine_batches to authenticated;
-- purchase_price deliberately excluded — only reachable through
-- v_medicine_batches below, which applies the role check itself.

drop view public.v_medicine_batches;

create view public.v_medicine_batches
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
from public.medicine_batches
where store_id = (select private.current_store_id()) or (select private.is_platform_admin());

comment on view public.v_medicine_batches is
  'medicine_batches with purchase_price masked to null for roles other than owner/pharmacist/accountant/platform_admin, and manual store_id scoping (definer-style view — the column-level revoke on the base table means it cannot be security_invoker). RX-006 fix, see this migration and 20260922090000. Use this view, not the base table, for any query that selects purchase_price.';

grant select on public.v_medicine_batches to authenticated;

notify pgrst, 'reload schema';
