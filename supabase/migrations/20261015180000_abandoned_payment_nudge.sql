-- Gentle "you were one step away" email, sent once to an owner who opened checkout the day before but never
-- paid. nudged_at claims the order (set before sending), so the 10:00 and 13:00 cron runs can never send it twice.
alter table public.razorpay_orders
  add column if not exists nudged_at timestamptz;

create index if not exists razorpay_orders_nudge_idx
  on public.razorpay_orders (created_at) where status = 'created' and nudged_at is null;
