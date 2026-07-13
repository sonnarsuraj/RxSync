-- Reporting views used by the dashboard and alerts. security_invoker = true
-- (Postgres 15+) makes each view enforce RLS as the querying user rather
-- than the view owner, so these stay store-scoped automatically — no
-- explicit store_id filter needed in application queries, though store_id
-- is exposed for display/grouping.

create view v_low_stock
with (security_invoker = true)
as
select
  m.id as medicine_id,
  m.store_id,
  m.name,
  m.unit_label,
  m.reorder_level,
  coalesce(sum(b.quantity_on_hand), 0) as total_quantity_on_hand
from medicines m
left join medicine_batches b on b.medicine_id = m.id
where m.is_active
group by m.id, m.store_id, m.name, m.unit_label, m.reorder_level
having coalesce(sum(b.quantity_on_hand), 0) <= m.reorder_level;

comment on view v_low_stock is 'Active medicines whose total stock across all batches is at or below reorder_level.';

create view v_expiring_batches
with (security_invoker = true)
as
select
  b.id as batch_id,
  b.store_id,
  b.medicine_id,
  m.name as medicine_name,
  b.batch_no,
  b.expiry_date,
  b.quantity_on_hand,
  (b.expiry_date - current_date) as days_to_expiry
from medicine_batches b
join medicines m on m.id = b.medicine_id
where b.quantity_on_hand > 0;

comment on view v_expiring_batches is 'In-stock batches with days_to_expiry for the app to filter into 30/60/90-day warning buckets (negative = already expired).';

grant select on v_low_stock to authenticated;
grant select on v_expiring_batches to authenticated;
