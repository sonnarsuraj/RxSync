-- Billing: the rate of a line can be changed at the counter (2026-12-02, store owner request).
--
-- create_sale priced every line from medicines.selling_price and ignored anything the client sent, so a tampered
-- request could not change prices. It now accepts an optional p_items[].unit_price: validated here (positive, and the
-- existing MRP check caps it at the batch MRP), used for that line of that bill only. Lines without it are priced
-- exactly as before. Same signature, so callers that don't send a rate keep working and this can go live before the
-- app. Body = the LIVE definition (pg_get_functiondef, 2026-12-02) with only the marked lines added; CREATE OR
-- REPLACE keeps owner, grants and SECURITY DEFINER.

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
  v_rate_text text;
  v_rate numeric;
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

    -- Rate changed at the counter for this bill only (the medicine's own price is untouched). Optional: without it the
    -- catalog price above is used, exactly as before. It must be a positive amount, and the MRP check below caps it at
    -- the batch MRP like any price. (A line discount could already take a line to zero, so this grants no new power.)
    v_rate_text := nullif(btrim(v_item ->> 'unit_price'), '');
    if v_rate_text is not null then
      v_rate := v_rate_text::numeric;
      if not (v_rate > 0 and v_rate < 1e9) then
        raise exception 'rate must be a positive amount for medicine %', v_medicine_id;
      end if;
      v_unit_price := round(v_rate, 2);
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

notify pgrst, 'reload schema';
