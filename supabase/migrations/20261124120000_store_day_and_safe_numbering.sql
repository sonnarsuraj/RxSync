-- Store-day correctness and safe document numbering (2026-11-24).
--
-- The database runs in UTC, but a store's day is the India calendar day. Three problems followed from using
-- current_date / now()::date:
--   1. Expired stock was sellable from 00:00 to 05:29 IST: `expiry_date < current_date` still compared with
--      yesterday's (UTC) date, and FEFO picks the earliest expiry first, so the just-expired batch was offered.
--   2. INV- / RET- / PRET- numbers carried the UTC date and their daily counter restarted at 05:30 IST.
--   3. Numbers were count(*) + 1 with no lock: two counters checking out together read the same count, the unique
--      index rejected one, and the cashier saw "Sale failed". (The original 2026-07-13 note deferred exactly this.)
-- Also:
--   4. Checkout idempotency: client_request_id used to be written by a separate UPDATE after create_sale
--      returned, so a retry that overlapped the first attempt billed twice. It is now part of the INSERT, behind a
--      per-request lock (see create_sale).
--   5. A return racing a cancel could pass the status check (plain read) and double-restore stock.
--
-- The function bodies below are the LIVE definitions (pg_get_functiondef, 2026-11-24) with only the marked
-- changes; scratchpad generator asserted each replacement matched exactly. Numbering keeps the same formats;
-- existing numbers are never rewritten. Switching the date to IST cannot collide with an existing number: the
-- generator starts from the IST-day count and then skips any number already taken.

-- ---------------------------------------------------------------------------
-- 1. The store day (mirror of todayKeyIST() in src/lib/date-utils.ts)
-- ---------------------------------------------------------------------------
create or replace function private.store_today()
returns date
language sql
stable
parallel safe
set search_path = ''
as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

comment on function private.store_today() is
  'Today''s India calendar date. Use instead of current_date (the DB is UTC). Mirror of todayKeyIST() in src/lib/date-utils.ts.';

-- ---------------------------------------------------------------------------
-- 2. Daily document numbers: PREFIX-YYYYMMDD-NNNN on the India day, serialized per store and kind.
--    The advisory lock is held until the caller's transaction ends, so the next caller sees this row.
--    Skips a number that already exists (never collides), and widens past 9999 instead of truncating
--    (lpad(10000, 4) = '1000' would have looped forever on the skip).
-- ---------------------------------------------------------------------------
create or replace function private.next_daily_doc_number(p_kind text, p_store_id bigint)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_today date := private.store_today();
  v_start timestamptz := v_today::timestamp at time zone 'Asia/Kolkata';
  v_end timestamptz := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';
  v_prefix text;
  v_n integer;
  v_number text;
  v_taken boolean;
begin
  if p_kind not in ('sale', 'sale_return', 'purchase_return') then
    raise exception 'unknown document kind %', p_kind;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('doc_number:' || p_kind || ':' || p_store_id::text, 0));

  if p_kind = 'sale' then
    v_prefix := 'INV-';
    select count(*) into v_n from public.sales
    where store_id = p_store_id and sale_date >= v_start and sale_date < v_end;
  elsif p_kind = 'sale_return' then
    v_prefix := 'RET-';
    select count(*) into v_n from public.sale_returns
    where store_id = p_store_id and return_date >= v_start and return_date < v_end;
  else
    v_prefix := 'PRET-';
    select count(*) into v_n from public.purchase_returns
    where store_id = p_store_id and return_date >= v_start and return_date < v_end;
  end if;

  v_prefix := v_prefix || to_char(v_today, 'YYYYMMDD') || '-';

  loop
    v_n := v_n + 1;
    v_number := v_prefix || case when v_n < 10000 then lpad(v_n::text, 4, '0') else v_n::text end;
    if p_kind = 'sale' then
      select exists (select 1 from public.sales where store_id = p_store_id and sale_number = v_number) into v_taken;
    elsif p_kind = 'sale_return' then
      select exists (select 1 from public.sale_returns where store_id = p_store_id and return_number = v_number) into v_taken;
    else
      select exists (select 1 from public.purchase_returns where store_id = p_store_id and return_number = v_number) into v_taken;
    end if;
    exit when not v_taken;
  end loop;

  return v_number;
end;
$$;

-- Only called from SECURITY DEFINER functions owned by postgres; nobody else needs them.
revoke all on function private.store_today() from public, anon, authenticated;
revoke all on function private.next_daily_doc_number(text, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Return vs cancel race: read the sale's status under FOR SHARE. If cancel_sale holds the row (FOR UPDATE),
--    this waits for it and then reads the committed status, so a return can no longer slip past a cancel.
--    FOR SHARE doesn't block other returns on the same bill (shared locks are compatible).
-- ---------------------------------------------------------------------------
create or replace function private.guard_sale_return_status()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_status public.sale_status;
begin
  select status into v_status
  from public.sales
  where id = new.sale_id
  for share;

  if v_status is distinct from 'completed' then
    raise exception 'cannot return items from a cancelled or returned sale';
  end if;
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. create_sale: + p_client_request_id (idempotent), IST numbering, IST expiry.
--    New parameter = new signature, so the old one is dropped first (two overloads would be ambiguous over
--    PostgREST). Callers that don't pass the id keep working: it defaults to null.
-- ---------------------------------------------------------------------------
drop function if exists public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text, numeric, boolean);

CREATE OR REPLACE FUNCTION public.create_sale(p_store_id bigint, p_items jsonb, p_customer_id bigint DEFAULT NULL::bigint, p_discount_amount numeric DEFAULT 0, p_payment_mode payment_mode DEFAULT 'cash'::payment_mode, p_amount_paid numeric DEFAULT 0, p_prescription_note text DEFAULT NULL::text, p_prescription_image_path text DEFAULT NULL::text, p_doctor_name text DEFAULT NULL::text, p_doctor_reg_no text DEFAULT NULL::text, p_cash_portion numeric DEFAULT NULL::numeric, p_round_cash boolean DEFAULT false, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_sale_id bigint;
  v_existing_sale_id bigint;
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

  -- Idempotent checkout: the counter retries a dropped request with the same id. The id is written in the same
  -- INSERT as the sale, and the lock makes an overlapping retry wait for the first attempt and then get its sale
  -- back, instead of billing (and deducting stock / charging udhaar) a second time.
  if p_client_request_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('sale_request:' || p_store_id::text || ':' || p_client_request_id::text, 0));
    select id into v_existing_sale_id
    from public.sales
    where store_id = p_store_id and client_request_id = p_client_request_id;
    if v_existing_sale_id is not null then
      return v_existing_sale_id;
    end if;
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

  v_sale_number := private.next_daily_doc_number('sale', p_store_id);

  insert into public.sales (
    store_id, sale_number, customer_id, user_id, payment_mode,
    prescription_note, prescription_image_path, status, doctor_name, doctor_reg_no, client_request_id
  ) values (
    p_store_id, v_sale_number, p_customer_id, (select auth.uid()), p_payment_mode,
    p_prescription_note, p_prescription_image_path, 'completed', p_doctor_name, p_doctor_reg_no, p_client_request_id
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

    if v_batch_expiry < private.store_today() then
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

revoke all on function public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text, numeric, boolean, uuid) from public, anon;
grant execute on function public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text, numeric, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. create_sale_return / create_purchase_return: IST numbering under the lock. Same signatures.
--    Live ACLs still granted EXECUTE to PUBLIC and anon (the functions refuse a null auth.uid(), so nothing was
--    exposed), but every other money RPC is authenticated-only: align them.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_sale_return(p_store_id bigint, p_sale_id bigint, p_items jsonb, p_reason text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_sale_customer_id bigint;
  v_sale_date timestamptz;
  v_sale_total numeric(12,2);
  v_sale_discount_amount numeric(12,2);
  v_is_old_era boolean;
  v_discount_ratio numeric;
  v_return_id bigint;
  v_return_number text;
  v_item jsonb;
  v_sale_item_id bigint;
  v_quantity integer;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_orig_quantity integer;
  v_orig_free_quantity integer;
  v_unit_price numeric(10,2);
  v_discount_percent numeric(5,2);
  v_gst_percent numeric(5,2);
  v_already_returned integer;
  v_raw_taxable numeric(12,2);
  v_raw_full_value numeric(12,2);
  v_line_refund numeric(12,2);
  v_total_refund numeric(12,2) := 0;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to process returns for this store';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'a return must have at least one item';
  end if;

  select customer_id, sale_date, total, discount_amount
  into v_sale_customer_id, v_sale_date, v_sale_total, v_sale_discount_amount
  from public.sales
  where id = p_sale_id and store_id = p_store_id;

  if not found then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  v_is_old_era := private.is_old_pricing_era(v_sale_date);
  v_discount_ratio := case
    when (v_sale_total + v_sale_discount_amount) > 0
    then v_sale_discount_amount / (v_sale_total + v_sale_discount_amount)
    else 0
  end;

  v_return_number := private.next_daily_doc_number('sale_return', p_store_id);

  insert into public.sale_returns (
    store_id, sale_id, return_number, reason, user_id
  ) values (
    p_store_id, p_sale_id, v_return_number, p_reason, (select auth.uid())
  ) returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_sale_item_id := (v_item ->> 'sale_item_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);

    if v_quantity <= 0 then
      raise exception 'return quantity must be positive for sale item %', v_sale_item_id;
    end if;

    -- Lock this line before checking how much of it has already been
    -- returned, so a concurrent return against the same line serializes
    -- instead of racing on a stale already-returned sum.
    select medicine_id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent
    into v_medicine_id, v_batch_id, v_orig_quantity, v_orig_free_quantity, v_unit_price, v_discount_percent, v_gst_percent
    from public.sale_items
    where id = v_sale_item_id and sale_id = p_sale_id
    for update;

    if not found then
      raise exception 'sale item % not found on this sale', v_sale_item_id;
    end if;

    select coalesce(sum(quantity), 0) into v_already_returned
    from public.sale_return_items
    where sale_item_id = v_sale_item_id;

    if v_already_returned + v_quantity > v_orig_quantity + v_orig_free_quantity then
      raise exception 'cannot return % units of sale item % — only % remain returnable',
        v_quantity, v_sale_item_id, (v_orig_quantity + v_orig_free_quantity - v_already_returned);
    end if;

    if v_is_old_era then
      v_raw_taxable := v_orig_quantity * v_unit_price * (1 - v_discount_percent / 100);
      v_raw_full_value := v_raw_taxable * (1 + v_gst_percent / 100);
    else
      v_raw_full_value := v_orig_quantity * v_unit_price * (1 - v_discount_percent / 100);
    end if;

    v_line_refund := round(
      (v_quantity::numeric / (v_orig_quantity + v_orig_free_quantity))
      * (v_raw_full_value * (1 - v_discount_ratio)),
      2
    );

    insert into public.sale_return_items (
      sale_return_id, sale_item_id, medicine_id, batch_id, quantity, refund_amount
    ) values (
      v_return_id, v_sale_item_id, v_medicine_id, v_batch_id, v_quantity, v_line_refund
    );

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand + v_quantity
    where id = v_batch_id;

    v_total_refund := v_total_refund + v_line_refund;
  end loop;

  update public.sale_returns
  set total_refund = round(v_total_refund, 2)
  where id = v_return_id;

  if v_sale_customer_id is not null and v_total_refund > 0 then
    insert into public.customer_credit_transactions (
      store_id, customer_id, sale_id, type, amount, note, created_by
    ) values (
      p_store_id, v_sale_customer_id, p_sale_id, 'adjustment', -round(v_total_refund, 2),
      'Sale return ' || v_return_number, (select auth.uid())
    );
  end if;

  return v_return_id;
end;
$function$;

revoke all on function public.create_sale_return(bigint, bigint, jsonb, text) from public, anon;
grant execute on function public.create_sale_return(bigint, bigint, jsonb, text) to authenticated;

CREATE OR REPLACE FUNCTION public.create_purchase_return(p_store_id bigint, p_purchase_id bigint, p_items jsonb, p_reason text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_purchase_supplier_id bigint;
  v_purchase_is_gst_inclusive boolean;
  v_return_id bigint;
  v_return_number text;
  v_item jsonb;
  v_purchase_item_id bigint;
  v_quantity integer;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_orig_quantity integer;
  v_orig_free_quantity integer;
  v_unit_cost numeric(10,2);
  v_discount_percent numeric(5,2);
  v_scheme_percent numeric(5,2);
  v_gst_percent numeric(5,2);
  v_already_returned integer;
  v_batch_qty integer;
  v_raw_taxable numeric(12,2);
  v_raw_full_value numeric(12,2);
  v_line_credit numeric(12,2);
  v_total_credit numeric(12,2) := 0;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to process returns for this store';
  end if;

  if not (select private.can_edit_inventory()) then
    raise exception 'not authorized to process purchase returns';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'a return must have at least one item';
  end if;

  select supplier_id, is_gst_inclusive into v_purchase_supplier_id, v_purchase_is_gst_inclusive
  from public.purchases
  where id = p_purchase_id and store_id = p_store_id;

  if not found then
    raise exception 'purchase % not found for this store', p_purchase_id;
  end if;

  v_return_number := private.next_daily_doc_number('purchase_return', p_store_id);

  insert into public.purchase_returns (
    store_id, purchase_id, return_number, reason, user_id
  ) values (
    p_store_id, p_purchase_id, v_return_number, p_reason, (select auth.uid())
  ) returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_purchase_item_id := (v_item ->> 'purchase_item_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);

    if v_quantity <= 0 then
      raise exception 'return quantity must be positive for purchase item %', v_purchase_item_id;
    end if;

    -- Lock this line before checking already-returned, same reasoning as
    -- create_sale_return above.
    select medicine_id, batch_id, quantity, free_quantity, unit_cost, discount_percent, scheme_percent, gst_percent
    into v_medicine_id, v_batch_id, v_orig_quantity, v_orig_free_quantity, v_unit_cost, v_discount_percent, v_scheme_percent, v_gst_percent
    from public.purchase_items
    where id = v_purchase_item_id and purchase_id = p_purchase_id
    for update;

    if not found then
      raise exception 'purchase item % not found on this purchase', v_purchase_item_id;
    end if;

    select coalesce(sum(quantity), 0) into v_already_returned
    from public.purchase_return_items
    where purchase_item_id = v_purchase_item_id;

    if v_already_returned + v_quantity > v_orig_quantity + v_orig_free_quantity then
      raise exception 'cannot return % units of purchase item % — only % remain returnable',
        v_quantity, v_purchase_item_id, (v_orig_quantity + v_orig_free_quantity - v_already_returned);
    end if;

    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id
    for update;

    if v_batch_qty < v_quantity then
      raise exception 'insufficient stock in batch % to return: have %, need %',
        v_batch_id, v_batch_qty, v_quantity;
    end if;

    if v_purchase_is_gst_inclusive then
      v_raw_full_value := v_orig_quantity * v_unit_cost * (1 - v_discount_percent / 100) * (1 - v_scheme_percent / 100);
    else
      v_raw_taxable := v_orig_quantity * v_unit_cost * (1 - v_discount_percent / 100) * (1 - v_scheme_percent / 100);
      v_raw_full_value := v_raw_taxable * (1 + v_gst_percent / 100);
    end if;

    v_line_credit := round(
      (v_quantity::numeric / (v_orig_quantity + v_orig_free_quantity)) * v_raw_full_value,
      2
    );

    insert into public.purchase_return_items (
      purchase_return_id, purchase_item_id, medicine_id, batch_id, quantity, credit_amount
    ) values (
      v_return_id, v_purchase_item_id, v_medicine_id, v_batch_id, v_quantity, v_line_credit
    );

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - v_quantity
    where id = v_batch_id;

    v_total_credit := v_total_credit + v_line_credit;
  end loop;

  update public.purchase_returns
  set total_credit = round(v_total_credit, 2)
  where id = v_return_id;

  if v_total_credit > 0 then
    insert into public.supplier_payable_transactions (
      store_id, supplier_id, purchase_id, type, amount, note, created_by
    ) values (
      p_store_id, v_purchase_supplier_id, p_purchase_id, 'adjustment', -round(v_total_credit, 2),
      'Purchase return ' || v_return_number, (select auth.uid())
    );
  end if;

  return v_return_id;
end;
$function$;

revoke all on function public.create_purchase_return(bigint, bigint, jsonb, text) from public, anon;
grant execute on function public.create_purchase_return(bigint, bigint, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. edit_sale: the two expiry checks use the India day. Same signature (grants kept).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.edit_sale(p_store_id bigint, p_sale_id bigint, p_expected_updated_at timestamp with time zone, p_items jsonb, p_discount_amount numeric, p_amount_paid numeric, p_reason text, p_prescription_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_sale public.sales%rowtype;
  v_item jsonb;
  v_line record;
  v_sale_item_id bigint;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_quantity integer;
  v_free_quantity integer;
  v_discount_percent numeric(5,2);
  v_unit_price numeric(10,2);
  v_gst_percent numeric(5,2);
  v_mrp numeric(10,2);
  v_rx boolean;
  v_any_rx boolean := false;
  v_batch_qty integer;
  v_batch_expiry date;
  v_batch_mrp numeric(10,2);
  v_old_units integer;
  v_kept_ids bigint[] := '{}';
  v_line_total_inclusive numeric(12,2);
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_total numeric(12,2) := 0;
  v_discount_ratio numeric;
  v_credit_amount numeric(12,2);
  v_old_credit_sum numeric(12,2);
  v_delta numeric(12,2);
  v_customer_balance numeric(12,2);
  v_customer_credit_limit numeric(12,2);
  v_before jsonb;
  v_after_items jsonb;
  v_changes jsonb;
  v_revision integer;
  v_prescription_note text;
  v_reason text;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = v_uid and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to edit a sale for this store';
  end if;

  if v_caller_role is null or v_caller_role not in ('owner', 'pharmacist', 'platform_admin') then
    raise exception 'only an owner or pharmacist can edit a bill';
  end if;

  -- trim() only strips spaces; a tab/newline-only reason must count as blank.
  if p_reason is null or p_reason !~ '\S' then
    raise exception 'a reason is required to edit a bill';
  end if;
  v_reason := btrim(p_reason, E' \t\r\n');

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'sale must have at least one item';
  end if;

  if p_discount_amount is null or p_discount_amount < 0 then
    raise exception 'discount cannot be negative';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;

  -- Postgres sorts NaN above every number, so NaN passes every "> x" /
  -- "< 0" check above and would land in the Udhaar ledger. Reject NaN and
  -- Infinity explicitly (both fail "< 1e12").
  if not (p_discount_amount < 1e12) then
    raise exception 'discount must be a valid amount';
  end if;

  if not (p_amount_paid < 1e12) then
    raise exception 'amount paid must be a valid amount';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  if v_sale.status <> 'completed' then
    raise exception 'only a completed sale can be edited';
  end if;

  if p_expected_updated_at is null or v_sale.updated_at <> p_expected_updated_at then
    raise exception 'bill was changed by someone else — reload and try again';
  end if;

  if private.is_old_pricing_era(v_sale.sale_date) then
    raise exception 'bills dated before 16-Jul-2026 cannot be edited';
  end if;

  if (now() at time zone 'Asia/Kolkata')::date > private.sale_edit_deadline(v_sale.sale_date) then
    raise exception 'edit window for this bill closed on %', private.sale_edit_deadline(v_sale.sale_date);
  end if;

  -- Lock the lines before checking for returns: create_sale_return locks the
  -- sale_items row it returns against, so a concurrent return either already
  -- committed (seen below) or waits for this edit to finish.
  perform 1 from public.sale_items where sale_id = p_sale_id for update;

  if exists (select 1 from public.sale_returns where sale_id = p_sale_id) then
    raise exception 'sale has returns — use Return Items instead of editing';
  end if;

  select jsonb_build_object(
    'subtotal', v_sale.subtotal,
    'discount_amount', v_sale.discount_amount,
    'cgst_amount', v_sale.cgst_amount,
    'sgst_amount', v_sale.sgst_amount,
    'igst_amount', v_sale.igst_amount,
    'total', v_sale.total,
    'amount_paid', v_sale.amount_paid,
    'payment_mode', v_sale.payment_mode,
    'customer_id', v_sale.customer_id,
    'prescription_note', v_sale.prescription_note,
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'sale_item_id', si.id,
      'medicine_id', si.medicine_id,
      'medicine_name', m.name,
      'batch_id', si.batch_id,
      'batch_no', b.batch_no,
      'quantity', si.quantity,
      'free_quantity', si.free_quantity,
      'unit_price', si.unit_price,
      'discount_percent', si.discount_percent,
      'gst_percent', si.gst_percent,
      'mrp', si.mrp
    ) order by si.id), '[]'::jsonb)
  )
  into v_before
  from public.sale_items si
  join public.medicines m on m.id = si.medicine_id
  join public.medicine_batches b on b.id = si.batch_id
  where si.sale_id = p_sale_id;

  -- Lock every batch this edit can touch, in id order, before changing any.
  perform 1
  from public.medicine_batches
  where store_id = p_store_id
    and id in (
      select batch_id from public.sale_items where sale_id = p_sale_id
      union
      select (e ->> 'batch_id')::bigint from jsonb_array_elements(p_items) e
      where nullif(e ->> 'batch_id', '') is not null
    )
  order by id
  for update;

  -- 1) Put every original unit (paid + free) back on its own batch. Step 2
  --    then takes the edited quantities out again, so an unchanged line nets
  --    to zero and a reduced line leaves the difference in stock.
  for v_line in
    select batch_id, sum(quantity + free_quantity) as qty
    from public.sale_items
    where sale_id = p_sale_id
    group by batch_id
  loop
    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand + v_line.qty
    where id = v_line.batch_id;
  end loop;

  -- 2) Apply the edited bill.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_sale_item_id := nullif(v_item ->> 'sale_item_id', '')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'free_quantity')::integer, 0);
    v_discount_percent := coalesce((v_item ->> 'discount_percent')::numeric, 0);
    v_medicine_id := null;
    v_batch_id := null;
    v_unit_price := null;
    v_gst_percent := null;
    v_mrp := null;
    v_rx := false;

    if v_quantity <= 0 then
      raise exception 'quantity must be positive for every line — remove the line instead';
    end if;

    if v_free_quantity < 0 then
      raise exception 'free quantity cannot be negative';
    end if;

    if v_discount_percent < 0 or v_discount_percent > 100 then
      raise exception 'discount percent must be between 0 and 100';
    end if;

    if v_sale_item_id is not null then
      -- A line that was already on the bill: original price/GST/MRP/batch.
      if v_sale_item_id = any(v_kept_ids) then
        raise exception 'sale item % listed twice', v_sale_item_id;
      end if;

      select medicine_id, batch_id, unit_price, gst_percent, mrp, quantity + free_quantity
      into v_medicine_id, v_batch_id, v_unit_price, v_gst_percent, v_mrp, v_old_units
      from public.sale_items
      where id = v_sale_item_id and sale_id = p_sale_id;

      if not found then
        raise exception 'sale item % not found on this sale', v_sale_item_id;
      end if;

      select quantity_on_hand, expiry_date into v_batch_qty, v_batch_expiry
      from public.medicine_batches
      where id = v_batch_id;

      if v_quantity + v_free_quantity > v_old_units and v_batch_expiry < private.store_today() then
        raise exception 'batch % has expired (expiry %) and cannot be sold', v_batch_id, v_batch_expiry;
      end if;

      select prescription_required into v_rx from public.medicines where id = v_medicine_id;

      update public.sale_items
      set quantity = v_quantity,
          free_quantity = v_free_quantity,
          discount_percent = v_discount_percent
      where id = v_sale_item_id;
    else
      -- A new line: priced and validated exactly like create_sale.
      v_medicine_id := (v_item ->> 'medicine_id')::bigint;
      v_batch_id := (v_item ->> 'batch_id')::bigint;

      select selling_price, gst_percent, prescription_required
      into v_unit_price, v_gst_percent, v_rx
      from public.medicines
      where id = v_medicine_id and store_id = p_store_id and is_active;

      if v_unit_price is null then
        raise exception 'medicine % not found for this store', v_medicine_id;
      end if;

      select quantity_on_hand, expiry_date, mrp into v_batch_qty, v_batch_expiry, v_batch_mrp
      from public.medicine_batches
      where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id;

      if v_batch_qty is null then
        raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
      end if;

      if v_batch_expiry < private.store_today() then
        raise exception 'batch % has expired (expiry %) and cannot be sold', v_batch_id, v_batch_expiry;
      end if;

      if v_batch_mrp > 0 and v_unit_price > v_batch_mrp then
        raise exception 'unit price (%) exceeds MRP (%) for medicine % batch %',
          v_unit_price, v_batch_mrp, v_medicine_id, v_batch_id;
      end if;

      v_mrp := case when v_batch_mrp > 0 then v_batch_mrp else v_unit_price end;

      insert into public.sale_items (
        sale_id, medicine_id, batch_id, quantity, free_quantity, unit_price, mrp, discount_percent, gst_percent
      ) values (
        p_sale_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_price, v_mrp, v_discount_percent, v_gst_percent
      )
      returning id into v_sale_item_id;
    end if;

    v_kept_ids := v_kept_ids || v_sale_item_id;

    if coalesce(v_rx, false) then
      v_any_rx := true;
    end if;

    -- Re-read after step 1 and any earlier line on the same batch.
    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id;

    if v_batch_qty < v_quantity + v_free_quantity then
      raise exception 'insufficient stock in batch %: have %, need %',
        v_batch_id, v_batch_qty, v_quantity + v_free_quantity;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - (v_quantity + v_free_quantity)
    where id = v_batch_id;

    -- Same reverse-GST math as create_sale (unit_price is GST-inclusive).
    v_line_total_inclusive := v_quantity * v_unit_price * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  -- 3) Lines left out of the payload were removed (their stock went back in step 1).
  delete from public.sale_items
  where sale_id = p_sale_id and not (id = any(v_kept_ids));

  v_prescription_note := coalesce(nullif(trim(p_prescription_note), ''), v_sale.prescription_note);
  if v_any_rx and (v_prescription_note is null or trim(v_prescription_note) = '') then
    raise exception 'a prescription note is required — this sale includes one or more prescription-only medicines';
  end if;

  if p_discount_amount > v_total then
    raise exception 'discount cannot exceed the sale subtotal and tax';
  end if;

  if p_discount_amount > 0 and v_total > 0 then
    v_discount_ratio := p_discount_amount / v_total;
    v_cgst := v_cgst * (1 - v_discount_ratio);
    v_sgst := v_sgst * (1 - v_discount_ratio);
  end if;

  v_total := v_total - p_discount_amount;
  v_cgst := round(v_cgst, 2);
  v_sgst := round(v_sgst, 2);
  v_subtotal := v_total - v_cgst - v_sgst;
  v_total := round(v_total, 2);

  select coalesce(jsonb_agg(jsonb_build_object(
    'sale_item_id', si.id,
    'medicine_id', si.medicine_id,
    'medicine_name', m.name,
    'batch_id', si.batch_id,
    'batch_no', b.batch_no,
    'quantity', si.quantity,
    'free_quantity', si.free_quantity,
    'unit_price', si.unit_price,
    'discount_percent', si.discount_percent,
    'gst_percent', si.gst_percent,
    'mrp', si.mrp
  ) order by si.id), '[]'::jsonb)
  into v_after_items
  from public.sale_items si
  join public.medicines m on m.id = si.medicine_id
  join public.medicine_batches b on b.id = si.batch_id
  where si.sale_id = p_sale_id;

  if v_after_items = v_before -> 'items'
     and p_discount_amount = v_sale.discount_amount
     and p_amount_paid = v_sale.amount_paid
     and v_prescription_note is not distinct from v_sale.prescription_note
  then
    raise exception 'nothing changed on this bill';
  end if;

  -- Payment rules (see header).
  v_credit_amount := v_total - p_amount_paid;

  if v_credit_amount > 0 and v_sale.customer_id is null then
    raise exception 'a customer must be selected to sell on credit';
  end if;

  if v_credit_amount < 0 then
    if v_sale.customer_id is null then
      raise exception 'amount paid cannot exceed the new bill total for a walk-in customer — refund the difference';
    end if;
    if p_amount_paid > v_sale.amount_paid then
      raise exception 'amount paid cannot be more than was already collected on this bill';
    end if;
  end if;

  update public.sales
  set subtotal = round(v_subtotal, 2),
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      -- Reset so the place-of-supply trigger re-derives IGST from the new
      -- CGST+SGST rather than adding the stale IGST on top.
      igst_amount = 0,
      total = v_total,
      amount_paid = p_amount_paid,
      prescription_note = v_prescription_note,
      edit_count = edit_count + 1,
      last_edited_at = now(),
      last_edited_by = v_uid
  where id = p_sale_id;

  -- Customer ledger: same convention as create_sale / update_sale_payment —
  -- this sale's own postings are its note-is-null rows (returns and
  -- cancellations carry a note), so post only the delta, note null, and the
  -- customer page folds it into the bill row.
  if v_sale.customer_id is not null then
    select coalesce(sum(amount), 0) into v_old_credit_sum
    from public.customer_credit_transactions
    where sale_id = p_sale_id and note is null;

    v_delta := v_credit_amount - v_old_credit_sum;

    if v_delta <> 0 then
      if v_delta > 0 then
        -- Only a bill that now owes MORE is checked against the limit; a
        -- reduction must never be blocked by an already-over-limit balance.
        select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
        from public.customers
        where id = v_sale.customer_id and store_id = p_store_id
        for update;

        if v_customer_credit_limit is not null and (v_customer_balance + v_delta) > v_customer_credit_limit then
          raise exception 'sale declined: would put customer balance at % against a credit limit of %',
            v_customer_balance + v_delta, v_customer_credit_limit;
        end if;
      end if;

      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, created_by
      ) values (
        p_store_id, v_sale.customer_id, p_sale_id, 'adjustment', v_delta, v_uid
      );
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'medicine_name', coalesce(a.e ->> 'medicine_name', b.e ->> 'medicine_name'),
    'batch_no', coalesce(a.e ->> 'batch_no', b.e ->> 'batch_no'),
    'old_qty', (b.e ->> 'quantity')::int,
    'new_qty', (a.e ->> 'quantity')::int,
    'old_free', (b.e ->> 'free_quantity')::int,
    'new_free', (a.e ->> 'free_quantity')::int,
    'old_disc', (b.e ->> 'discount_percent')::numeric,
    'new_disc', (a.e ->> 'discount_percent')::numeric,
    'unit_price', coalesce(a.e ->> 'unit_price', b.e ->> 'unit_price')::numeric
  ) order by coalesce(a.e ->> 'medicine_name', b.e ->> 'medicine_name')), '[]'::jsonb)
  into v_changes
  from jsonb_array_elements(v_before -> 'items') b(e)
  full join jsonb_array_elements(v_after_items) a(e)
    on (a.e ->> 'sale_item_id') = (b.e ->> 'sale_item_id')
  where a.e is null
     or b.e is null
     or (a.e ->> 'quantity') <> (b.e ->> 'quantity')
     or (a.e ->> 'free_quantity') <> (b.e ->> 'free_quantity')
     or (a.e ->> 'discount_percent')::numeric <> (b.e ->> 'discount_percent')::numeric;

  v_revision := v_sale.edit_count + 1;

  insert into public.sale_revisions (
    store_id, sale_id, revision_no, edited_by, reason,
    before_total, after_total, before_amount_paid, after_amount_paid,
    changes, before_snapshot
  ) values (
    p_store_id, p_sale_id, v_revision, v_uid, v_reason,
    v_sale.total, v_total, v_sale.amount_paid, p_amount_paid,
    v_changes, v_before
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    v_uid, p_store_id, 'sale.edit', p_sale_id::text,
    jsonb_build_object(
      'sale_number', v_sale.sale_number,
      'reason', v_reason,
      'revision', v_revision,
      'before_total', v_sale.total,
      'after_total', v_total,
      'before_amount_paid', v_sale.amount_paid,
      'after_amount_paid', p_amount_paid
    )
  );

  return v_revision;
end;
$function$;

notify pgrst, 'reload schema';
