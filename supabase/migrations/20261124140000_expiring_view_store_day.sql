-- v_expiring_batches.days_to_expiry on the India day (2026-11-24).
--
-- days_to_expiry was expiry_date - CURRENT_DATE, and the database runs in UTC, so from 00:00 to 05:29 IST every count
-- was a day out: a batch that expired yesterday read "0 days left" (not yet expired) on the dashboard, the expiry
-- report and the alerts. Same root cause as 20261124120000 (selling), on the reporting side.
--
-- The expression is inlined (same as private.store_today()) because this is a security_invoker view: it runs as the
-- signed-in user, who has no EXECUTE on private.store_today(). CREATE OR REPLACE keeps the columns, their order,
-- security_invoker and every grant. Live definition read 2026-11-24; only days_to_expiry changes.

create or replace view public.v_expiring_batches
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
  (b.expiry_date - (now() at time zone 'Asia/Kolkata')::date) as days_to_expiry
from public.medicine_batches b
join public.medicines m on m.id = b.medicine_id
where b.quantity_on_hand > 0;

comment on view public.v_expiring_batches is
  'In-stock batches with days_to_expiry counted from today''s India date (negative = already expired), for 30/60/90-day buckets.';
