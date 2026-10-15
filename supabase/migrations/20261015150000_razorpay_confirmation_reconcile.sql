-- Razorpay follow-ups:
-- confirmation_emailed_at: the "your plan is active" email is sent exactly once, whichever of the verify
--   route, the webhook or the reconcile check activates the order first (claimed with an UPDATE ... IS NULL).
-- checked_at: throttles the reconcile check (a paid-but-never-activated order is found by asking Razorpay
--   for the payments on the order) so an abandoned order isn't re-checked on every page view.
alter table public.razorpay_orders
  add column if not exists confirmation_emailed_at timestamptz,
  add column if not exists checked_at timestamptz;

create index if not exists razorpay_orders_open_idx
  on public.razorpay_orders (store_id, created_at desc) where status = 'created';
