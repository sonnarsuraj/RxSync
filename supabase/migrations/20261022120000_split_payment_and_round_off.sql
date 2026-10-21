-- Two counter practices that the sale record could not express:
--
-- 1. SPLIT PAYMENT. A customer pays part in cash and part by UPI (bill 542 = 42 cash + 500 UPI). The sale stays a UPI
--    sale (payment_mode = 'upi', amount_paid = what was collected) and `cash_portion` records how much of that was
--    cash. UPI part = amount_paid - cash_portion. NULL = not a split (every existing sale).
--
-- 2. CASH ROUND-OFF. A cash bill of 542.70 is settled at 543. `round_off` (+0.30) is the difference, and
--    total = taxable + GST + round_off, so the cash taken equals the bill total and the drawer balances.
--    The taxable value and GST are NOT touched. 0 = no rounding (every existing sale, and every non-cash sale).
--
-- create_sale is the only place either is decided; both are validated here, not trusted from the browser.

alter table public.sales add column if not exists cash_portion numeric(12, 2);
alter table public.sales add column if not exists round_off numeric(5, 2) not null default 0;

alter table public.sales drop constraint if exists sales_cash_portion_valid;
alter table public.sales
  add constraint sales_cash_portion_valid
  check (cash_portion is null or (cash_portion > 0 and payment_mode = 'upi' and cash_portion < amount_paid));

alter table public.sales drop constraint if exists sales_round_off_valid;
alter table public.sales add constraint sales_round_off_valid check (round_off > -1 and round_off < 1);

-- The existing guard (20261009161004) stops a signed-in user editing a bill's money columns straight through the API.
-- The two new columns are money columns too: without this, a cash payment could be re-labelled as UPI (or the
-- round-off changed) by anyone who can update a sale. SECURITY DEFINER RPCs and the service role are unaffected.
create or replace function private.guard_sales_money_columns()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- SECURITY DEFINER RPCs run as their owner, service_role is server-only;
  -- only a direct client UPDATE runs as authenticated/anon.
  if current_user in ('authenticated', 'anon') and (
    new.subtotal is distinct from old.subtotal
    or new.discount_amount is distinct from old.discount_amount
    or new.cgst_amount is distinct from old.cgst_amount
    or new.sgst_amount is distinct from old.sgst_amount
    or new.igst_amount is distinct from old.igst_amount
    or new.total is distinct from old.total
    or new.amount_paid is distinct from old.amount_paid
    or new.cash_portion is distinct from old.cash_portion
    or new.round_off is distinct from old.round_off
    or new.status is distinct from old.status
    or new.customer_id is distinct from old.customer_id
    or new.sale_number is distinct from old.sale_number
    or new.sale_date is distinct from old.sale_date
    or new.edit_count is distinct from old.edit_count
    or new.last_edited_at is distinct from old.last_edited_at
    or new.last_edited_by is distinct from old.last_edited_by
  ) then
    raise exception 'bill amounts can only be changed through Edit Bill / Edit Payment / Cancel'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Keeps the two columns honest when a sale is edited later (Edit Bill, Edit Payment, cancel), without touching
-- those functions:
--  * a split describes ONE payment. If the payment mode or the amount paid changes, the split no longer applies;
--  * a round-off belongs to the total it was added to. If the total is recalculated, it starts again from 0.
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

  if new.total is distinct from old.total and new.round_off is not distinct from old.round_off then
    new.round_off := 0;
  end if;

  return new;
end;
$$;

drop trigger if exists sales_split_round_guard on public.sales;
create trigger sales_split_round_guard
  before update on public.sales
  for each row execute function public.sales_split_round_guard();

-- ---------------------------------------------------------------------------
-- create_sale: same as 20261009191749 plus p_cash_portion and p_round_cash.
-- The signature changes, so the old one is dropped first (two overloads would be ambiguous over PostgREST).
-- ---------------------------------------------------------------------------
drop function if exists public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text);

create or replace function public.create_sale(
  p_store_id bigint,
  p_items jsonb,
  p_customer_id bigint default null,
  p_discount_amount numeric default 0,
  p_payment_mode public.payment_mode default 'cash',
  p_amount_paid numeric default 0,
  p_prescription_note text default null,
  p_prescription_image_path text default null,
  p_doctor_name text default null,
  p_doctor_reg_no text default null,
  p_cash_portion numeric default null,
  p_round_cash boolean default false
)
returns bigint
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_caller_store_id bigint;
  v_sale_id bigint;
  v_sale_number text;
  v_subtotal numeric(12, 2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_total numeric(12, 2) := 0;
  v_round_off numeric(5, 2) := 0;
  v_payable numeric(12, 2);
  v_credit_amount numeric(12, 2);
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_quantity integer;
  v_free_quantity integer;
  v_mrp numeric(10,2);
  v_discount_percent numeric(5,2);
  v_unit_price numeric(10, 2);
  v_gst_percent numeric(5, 2);
  v_prescription_required boolean;
  v_any_rx_required boolean := false;
  v_batch_qty integer;
  v_batch_expiry date;
  v_batch_mrp numeric(10, 2);

  v_line_total_inclusive numeric(12, 2);
  v_line_taxable_value numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_total_qty_to_deduct integer;
  v_discount_ratio numeric;
  v_customer_balance numeric(12, 2);
  v_customer_credit_limit numeric(12, 2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to bill for this store';
  end if;

  if p_customer_id is not null
     and not exists (select 1 from public.customers where id = p_customer_id and store_id = p_store_id)
  then
    raise exception 'customer % not found for this store', p_customer_id;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'sale must have at least one item';
  end if;

  if p_discount_amount < 0 then
    raise exception 'discount cannot be negative';
  end if;

  if p_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;

  -- A split is cash + UPI of one payment, recorded on a UPI sale. (NaN/Infinity fail the range test.)
  if p_cash_portion is not null then
    if p_payment_mode <> 'upi' then
      raise exception 'a cash portion can only be recorded on a UPI payment';
    end if;
    if not (p_cash_portion > 0 and p_cash_portion < 1e12) then
      raise exception 'cash portion must be a valid amount';
    end if;
  end if;

  select 'INV-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_sale_number
  from public.sales
  where store_id = p_store_id and sale_date::date = current_date;

  insert into public.sales (
    store_id, sale_number, customer_id, user_id, payment_mode,
    prescription_note, prescription_image_path, status, doctor_name, doctor_reg_no
  ) values (
    p_store_id, v_sale_number, p_customer_id, (select auth.uid()), p_payment_mode,
    p_prescription_note, p_prescription_image_path, 'completed', p_doctor_name, p_doctor_reg_no
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicine_id')::bigint;
    v_batch_id := (v_item ->> 'batch_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'free_quantity')::integer, 0);
    v_discount_percent := coalesce((v_item ->> 'discount_percent')::numeric, 0);

    if v_quantity <= 0 then
      raise exception 'quantity must be positive for medicine %', v_medicine_id;
    end if;

    if v_discount_percent < 0 or v_discount_percent > 100 then
      raise exception 'discount percent must be between 0 and 100 for medicine %', v_medicine_id;
    end if;

    v_total_qty_to_deduct := v_quantity + v_free_quantity;

    select selling_price, gst_percent, prescription_required
    into v_unit_price, v_gst_percent, v_prescription_required
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id and is_active;

    if v_unit_price is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    if v_prescription_required then
      v_any_rx_required := true;
    end if;

    select quantity_on_hand, expiry_date, mrp into v_batch_qty, v_batch_expiry, v_batch_mrp
    from public.medicine_batches
    where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id
    for update;

    if v_batch_qty is null then
      raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
    end if;

    if v_batch_expiry < current_date then
      raise exception 'batch % has expired (expiry %) and cannot be sold', v_batch_id, v_batch_expiry;
    end if;

    if v_batch_mrp > 0 and v_unit_price > v_batch_mrp then
      raise exception 'unit price (%) exceeds MRP (%) for medicine % batch %',
        v_unit_price, v_batch_mrp, v_medicine_id, v_batch_id;
    end if;

    -- Fall back to the catalog price when the batch's own mrp was never set
    -- (a real state — see opening-stock-import gotcha in brain.md) rather
    -- than storing a bare 0, mirroring the client's prior fallback.
    v_mrp := case when v_batch_mrp > 0 then v_batch_mrp else v_unit_price end;

    if v_batch_qty < v_total_qty_to_deduct then
      raise exception 'insufficient stock in batch %: have %, need %',
        v_batch_id, v_batch_qty, v_total_qty_to_deduct;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - v_total_qty_to_deduct
    where id = v_batch_id;

    insert into public.sale_items (
      sale_id, medicine_id, batch_id, quantity, free_quantity, unit_price, mrp, discount_percent, gst_percent
    ) values (
      v_sale_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_price, v_mrp, v_discount_percent, v_gst_percent
    );

    -- Reverse GST Calculation (Assuming unit_price is inclusive of GST)
    v_line_total_inclusive := v_quantity * v_unit_price * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    -- Subtotal in sales table will track the Taxable Value
    v_subtotal := v_subtotal + v_line_taxable_value;
    -- Accumulated unrounded — rounded exactly once, after discount proration below.
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);

    -- Total will track the Inclusive Value
    v_total := v_total + v_line_total_inclusive;
  end loop;

  if v_any_rx_required and (p_prescription_note is null or trim(p_prescription_note) = '') then
    raise exception 'a prescription note is required — this sale includes one or more prescription-only medicines';
  end if;

  -- v_total here is the pre-discount inclusive total (line-level discounts
  -- are already folded in above; this is only the invoice-level discount).
  if p_discount_amount > v_total then
    raise exception 'discount cannot exceed the sale subtotal and tax';
  end if;

  -- A flat invoice-level discount reduces every line proportionally, so the
  -- tax reported must shrink with it too, not just the total.
  if p_discount_amount > 0 and v_total > 0 then
    v_discount_ratio := p_discount_amount / v_total;
    v_cgst := v_cgst * (1 - v_discount_ratio);
    v_sgst := v_sgst * (1 - v_discount_ratio);
  end if;

  v_total := v_total - p_discount_amount;
  v_cgst := round(v_cgst, 2);
  v_sgst := round(v_sgst, 2);
  -- Taxable value is worked out BEFORE any round-off: rounding the cash does not change what was sold or the tax on it.
  v_subtotal := v_total - v_cgst - v_sgst;

  -- Cash settled to the nearest rupee (half up). Only for a cash bill, and only when the counter asked for it.
  if p_round_cash and p_payment_mode = 'cash' then
    v_round_off := round(v_total, 0) - v_total;
  end if;
  v_payable := v_total + v_round_off;

  -- Cash tendered above the bill is change handed back, not payment: record
  -- at most the bill total (billing-client.tsx caps it too; this covers
  -- direct API calls). Found 2026-10-09: paid 1987.20 on a 1589.76 bill.
  if p_amount_paid > v_payable then
    p_amount_paid := v_payable;
  end if;

  if p_cash_portion is not null and not (p_cash_portion < p_amount_paid) then
    raise exception 'cash portion must be less than the amount paid';
  end if;

  v_credit_amount := v_payable - p_amount_paid;
  if v_credit_amount > 0 then
    if p_customer_id is null then
      raise exception 'a customer must be selected to sell on credit';
    end if;

    -- NEW: for update — see migration header. Without this lock, two
    -- concurrent credit sales for the same customer both read the same
    -- starting balance and can both pass the check below.
    select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
    from public.customers
    where id = p_customer_id and store_id = p_store_id
    for update;

    if v_customer_credit_limit is not null and (v_customer_balance + v_credit_amount) > v_customer_credit_limit then
      raise exception 'sale declined: would put customer balance at % against a credit limit of %',
        v_customer_balance + v_credit_amount, v_customer_credit_limit;
    end if;
  end if;

  update public.sales
  set subtotal = round(v_subtotal, 2),
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      round_off = v_round_off,
      total = v_payable,
      amount_paid = p_amount_paid,
      cash_portion = p_cash_portion
  where id = v_sale_id;

  if v_credit_amount > 0 then
    insert into public.customer_credit_transactions (
      store_id, customer_id, sale_id, type, amount, created_by
    ) values (
      p_store_id, p_customer_id, v_sale_id, 'sale_credit', v_credit_amount, (select auth.uid())
    );
  end if;

  return v_sale_id;
end;
$function$;

revoke all on function public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text, numeric, boolean) from public, anon;
grant execute on function public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text, numeric, boolean) to authenticated;
