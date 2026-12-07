-- Block staff (non-owner / non-pharmacist) from selling below batch purchase cost inside create_sale (NOT YET APPLIED).
-- Owners, pharmacists, and platform_admins can still override (e.g. clearing near-expiry stock).
-- Body = 20261202120000_create_sale_rate_override.sql with only the role + purchase_price check added.

CREATE OR REPLACE FUNCTION public.create_sale(p_store_id bigint, p_items jsonb, p_customer_id bigint DEFAULT NULL::bigint, p_discount_amount numeric DEFAULT 0, p_payment_mode payment_mode DEFAULT 'cash'::payment_mode, p_amount_paid numeric DEFAULT 0, p_prescription_note text DEFAULT NULL::text, p_prescription_image_path text DEFAULT NULL::text, p_doctor_name text DEFAULT NULL::text, p_doctor_reg_no text DEFAULT NULL::text, p_cash_portion numeric DEFAULT NULL::numeric, p_round_cash boolean DEFAULT false, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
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
  v_batch_cost numeric(10, 2);
  v_cost_incl_gst boolean;

  v_line_total_inclusive numeric(12, 2);
  v_line_taxable_value numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_total_qty_to_deduct integer;
  v_discount_ratio numeric;
  v_customer_balance numeric(12, 2);
  v_customer_credit_limit numeric(12, 2);
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to bill for this store';
  end if;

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

    select quantity_on_hand, expiry_date, mrp, purchase_price
    into v_batch_qty, v_batch_expiry, v_batch_mrp, v_batch_cost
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

    -- Staff cannot sell below batch purchase cost; owner/pharmacist can override.
    -- purchase_price is the bill's unit_cost net of discount, so it INCLUDES GST when that purchase was entered as
    -- "rates include GST" (the default). Compare like with like, using the batch's latest purchase bill
    -- (no bill, e.g. opening stock = treated as inclusive: never block a sale on a guess).
    v_cost_incl_gst := null;
    if coalesce(v_caller_role::text, '') not in ('owner', 'pharmacist', 'platform_admin')
       and v_batch_cost is not null and v_batch_cost > 0 then
      select p.is_gst_inclusive into v_cost_incl_gst
      from public.purchase_items pi
      join public.purchases p on p.id = pi.purchase_id
      where pi.batch_id = v_batch_id and p.store_id = p_store_id
      order by pi.id desc
      limit 1;
    end if;
    if coalesce(v_caller_role::text, '') not in ('owner', 'pharmacist', 'platform_admin')
       and v_batch_cost is not null
       and v_batch_cost > 0
       and (
         (v_unit_price * (1 - (v_discount_percent / 100)))
         / (case when coalesce(v_cost_incl_gst, true) then 1 else (1 + (v_gst_percent / 100)) end)
       ) < (v_batch_cost - 0.005)
    then
      raise exception 'below cost sale requires owner or pharmacist approval for medicine %', v_medicine_id;
    end if;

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

    v_line_total_inclusive := v_quantity * v_unit_price * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  if v_any_rx_required and (p_prescription_note is null or trim(p_prescription_note) = '') then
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

  if p_round_cash and p_payment_mode = 'cash' then
    v_round_off := round(v_total, 0) - v_total;
  end if;
  v_payable := v_total + v_round_off;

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
