-- How the amount paid on a purchase was paid, so the cash book can deduct cash paid to suppliers at the time of purchase.
-- Additive only: a nullable column. Purchases recorded before this stay null and are never counted as cash.
alter table public.purchases
  add column if not exists payment_mode text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'purchases_payment_mode_check'
  ) then
    alter table public.purchases
      add constraint purchases_payment_mode_check
      check (payment_mode is null or payment_mode in ('cash', 'upi', 'bank', 'other'));
  end if;
end $$;
