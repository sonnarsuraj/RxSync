-- Fix two bugs found in create_sale during a GST-correctness audit:
--
-- 1. The 2026-07-13 `billing_validation_guards` migration deliberately added
--    three checks to create_sale (discount can't be negative, amount paid
--    can't be negative, discount can't exceed the sale's own total) to
--    prevent an oversized discount from driving `total` negative — which
--    would then make `v_credit_amount = total - amount_paid` negative too,
--    silently skipping the credit-ledger entry for an unpaid sale (a real
--    accounting-integrity bug, not a display issue). The 2026-07-16
--    `update_rpc_for_invoice_lines` migration fully replaced create_sale for
--    the reverse-GST-calc feature and, being a complete CREATE OR REPLACE,
--    silently dropped all three guards. This restores them.
--
-- 2. That same 2026-07-16 rewrite left CGST/SGST untouched when a discount
--    is applied — only `total` was reduced, and `subtotal` was then forced
--    to `total - cgst - sgst` to keep the numbers self-consistent. Net
--    effect: the saved/printed invoice reports an inflated CGST+SGST and a
--    deflated Taxable Value relative to the actual discounted sale value —
--    a real GST-compliance defect. Fixed by proportionally reducing
--    CGST/SGST by the discount's share of the pre-discount total before
--    deriving subtotal, so tax reported always matches the discounted value
--    while still preserving subtotal + cgst + sgst == total exactly.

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
  v_cgst numeric(12, 2) := 0;
  v_sgst numeric(12, 2) := 0;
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
  v_batch_qty integer;

  v_line_total_inclusive numeric(12, 2);
  v_line_taxable_value numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_total_qty_to_deduct integer;
  v_discount_ratio numeric;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to bill for this store';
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
    v_mrp := coalesce((v_item ->> 'mrp')::numeric, 0);
    v_discount_percent := coalesce((v_item ->> 'discount_percent')::numeric, 0);

    v_total_qty_to_deduct := v_quantity + v_free_quantity;

    if v_total_qty_to_deduct <= 0 then
      raise exception 'total quantity must be positive for medicine %', v_medicine_id;
    end if;

    select selling_price, gst_percent into v_unit_price, v_gst_percent
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id and is_active;

    if v_unit_price is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id
    for update;

    if v_batch_qty is null then
      raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
    end if;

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
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);

    -- Total will track the Inclusive Value
    v_total := v_total + v_line_total_inclusive;
  end loop;

  -- v_total here is the pre-discount inclusive total (line-level discounts
  -- are already folded in above; this is only the invoice-level discount).
  if p_discount_amount > v_total then
    raise exception 'discount cannot exceed the sale subtotal and tax';
  end if;

  -- A flat invoice-level discount reduces every line proportionally, so the
  -- tax reported must shrink with it too, not just the total.
  if p_discount_amount > 0 and v_total > 0 then
    v_discount_ratio := p_discount_amount / v_total;
    v_cgst := round(v_cgst * (1 - v_discount_ratio), 2);
    v_sgst := round(v_sgst * (1 - v_discount_ratio), 2);
  end if;

  v_total := v_total - p_discount_amount;
  v_subtotal := v_total - v_cgst - v_sgst;

  update public.sales
  set subtotal = round(v_subtotal, 2),
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = round(v_total, 2),
      amount_paid = p_amount_paid
  where id = v_sale_id;

  v_credit_amount := round(v_total, 2) - p_amount_paid;
  if v_credit_amount > 0 then
    if p_customer_id is null then
      raise exception 'a customer must be selected to sell on credit';
    end if;

    insert into public.customer_credit_transactions (
      store_id, customer_id, sale_id, type, amount, created_by
    ) values (
      p_store_id, p_customer_id, v_sale_id, 'sale_credit', v_credit_amount, (select auth.uid())
    );
  end if;

  return v_sale_id;
end;
$$;
