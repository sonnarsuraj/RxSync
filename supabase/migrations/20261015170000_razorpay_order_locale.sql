-- The language the owner was using when the order was created, so a confirmation email sent from the
-- webhook or the reconcile check (no cookie there) still goes out in their language.
alter table public.razorpay_orders
  add column if not exists locale text check (locale in ('en', 'hi', 'mr'));
