-- Cash round-off belongs to the bill amounts it was added to (total = taxable + GST + round_off).
--
-- sales_split_round_guard reset round_off only when `total` changed. An Edit Bill whose NEW exact total happens to
-- equal the OLD rounded total (old 542.70 + 0.30 = 543.00; edited lines now come to exactly 543.00) left total
-- unchanged, so the old 0.30 stayed on a bill that no longer needs it and the header stopped adding up.
-- Now it also resets when any amount the total is built from changes (subtotal, discount, GST). Edit Payment (amount
-- paid / mode only) and Cancel (status) change none of these, so their rounded bills keep their round-off as before.
-- Checked live 2026-12-02: no existing bill is in this state (4 rounded bills, all add up).

create or replace function public.sales_split_round_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.cash_portion is not null
     and (
       new.payment_mode <> 'upi'
       or (new.amount_paid is distinct from old.amount_paid and new.cash_portion is not distinct from old.cash_portion)
       or new.cash_portion <= 0
       or new.cash_portion >= new.amount_paid
     )
  then
    new.cash_portion := null;
  end if;

  if new.round_off is not distinct from old.round_off
     and (
       new.total is distinct from old.total
       or new.subtotal is distinct from old.subtotal
       or new.discount_amount is distinct from old.discount_amount
       or new.cgst_amount is distinct from old.cgst_amount
       or new.sgst_amount is distinct from old.sgst_amount
       or new.igst_amount is distinct from old.igst_amount
     )
  then
    new.round_off := 0;
  end if;

  return new;
end;
$$;
