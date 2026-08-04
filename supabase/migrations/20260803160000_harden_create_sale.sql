-- Whole-app audit (2026-08-03) found several real gaps in create_sale, all
-- fixed together here since they touch the same function and per-item loop:
--
-- 1. No credit-limit ceiling existed anywhere in the app — any customer could
--    be extended unlimited Udhaar. Adds customers.credit_limit (nullable —
--    null means "no limit", so every existing customer is unaffected until a
--    limit is explicitly set) and rejects a credit-mode sale that would push
--    the customer's balance past it.
-- 2. discount_percent was bounded in the Zod schema (client/action layer)
--    but never at the actual privilege boundary — create_sale is directly
--    GRANTed to `authenticated`, so a line at e.g. 500% could reach the DB
--    with only the invoice-level aggregate check protecting it. Now checked
--    per line, matching the 0-100 range the UI already enforces.
-- 3. A quantity=0/free_quantity>0 line passed this function's own guard
--    (which only checked the sum) and then died on the DB's own
--    sale_items_quantity_positive check — a confusing generic failure with
--    no indication which line or why. Now checked explicitly up front.
-- 4. Batches could be sold past their expiry with zero warning — FEFO's own
--    ordering (earliest-expiry-first) means an already-expired batch, if
--    it's the only one in stock, was exactly the one auto-selected. Now
--    rejected server-side (the authoritative boundary — FEFO batch choice
--    itself is still a client-side convention, this only blocks the expired
--    case regardless of how a batch_id reached this function).
-- 5. Nothing compared the billed unit_price (medicines.selling_price, store-
--    wide) against MRP, which is a legal per-batch/lot ceiling in India and
--    can legitimately differ from the catalog price for a specific lot. Now
--    fetches the batch's own mrp server-side (never trusting the client's
--    copy) and rejects unit_price > mrp; the stored sale_items.mrp also now
--    always comes from this server-fetched value instead of client input.
-- 6. prescription_required (medicines) was only ever checked client-side in
--    billing-client.tsx as a toast before calling the server action — the
--    RPC itself never looked at it, so calling the action or this function
--    any other way could sell a prescription-only medicine with no note on
--    record at all. Now enforced here.
-- 7. CGST/SGST were rounded per-line-half inside the loop, then rounded
--    *again* by the discount-ratio scaling step — two rounding passes
--    compounding drift. Now accumulated as exact numeric through the whole
--    calculation and rounded exactly once, at the final assignment (matches
--    the pattern subtotal already relied on: derived from the *rounded*
--    total/cgst/sgst so the invariant subtotal+cgst+sgst=total still holds
--    exactly, but the reported tax figures themselves stop absorbing
--    compounding paisa-level drift from being rounded twice).
-- 8. Self-review catch: p_customer_id was never checked against p_store_id
--    anywhere. Since this function is SECURITY DEFINER (bypasses RLS), any
--    authenticated caller could pass another store's customer_id and this
--    would happily insert a sales row referencing it and — on a credit sale
--    — a customer_credit_transactions row that corrupts *that* store's
--    customer's balance via the apply-balance trigger. Also silently made
--    the new credit-limit check in fix #1 a no-op for a mismatched customer
--    (the SELECT would find no row, leaving the limit variable NULL). Now
--    rejected up front, before any other work happens.
-- 9. Self-review catch: the MRP fix in #5 always set sale_items.mrp from the
--    batch's own mrp column, including when that column is legitimately 0
--    (an unset/never-entered value — a real, already-documented scenario for
--    batches created via opening-stock import without a selling price). That
--    silently zeroed out the stored MRP instead of falling back to the
--    medicine's catalog selling_price, which is what the client used to send
--    (billing-client.tsx's own `batch.mrp || medicine.selling_price`). Now
--    mirrors that same fallback server-side.

alter table customers add column credit_limit numeric(12,2);

create or replace function public.create_sale(
  p_store_id bigint,
  p_items jsonb,
  p_customer_id bigint default null,
  p_discount_amount numeric default 0,
  p_payment_mode public.payment_mode default 'cash',
  p_amount_paid numeric default 0,
  p_prescription_note text default null,
  p_prescription_image_path text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_sale_id bigint;
  v_sale_number text;
  v_subtotal numeric(12, 2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_total numeric(12, 2) := 0;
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

  select 'INV-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_sale_number
  from public.sales
  where store_id = p_store_id and sale_date::date = current_date;

  insert into public.sales (
    store_id, sale_number, customer_id, user_id, payment_mode,
    prescription_note, prescription_image_path, status
  ) values (
    p_store_id, v_sale_number, p_customer_id, (select auth.uid()), p_payment_mode,
    p_prescription_note, p_prescription_image_path, 'completed'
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
  v_subtotal := v_total - v_cgst - v_sgst;

  v_credit_amount := round(v_total, 2) - p_amount_paid;
  if v_credit_amount > 0 then
    if p_customer_id is null then
      raise exception 'a customer must be selected to sell on credit';
    end if;

    select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
    from public.customers
    where id = p_customer_id and store_id = p_store_id;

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
      total = round(v_total, 2),
      amount_paid = p_amount_paid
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
$$;
