-- Guards create_sale against a discount that exceeds the sale's own
-- subtotal+tax. Without this, an oversized discount produced a *negative*
-- total, which then inverted the credit-ledger math in the branch below
-- (v_credit_amount = v_total - p_amount_paid going negative on an unpaid
-- sale would have skipped the credit entry instead of raising it — a real
-- accounting-integrity bug, not just a display glitch). Also rejects a
-- negative discount/amount_paid outright, which the client already
-- prevents via `min` on the inputs but the database is the authoritative
-- check since create_sale is the only path that can write a sale.
--
-- Same function body as the original migration, with three additions:
-- the two `if ... raise exception` blocks below, and the discount-vs-
-- taxed-subtotal check right before the total is computed.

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
  v_unit_price numeric(10, 2);
  v_gst_percent numeric(5, 2);
  v_batch_qty integer;
  v_line_total numeric(12, 2);
  v_line_gst numeric(12, 2);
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
    v_quantity := (v_item ->> 'quantity')::integer;

    if v_quantity is null or v_quantity <= 0 then
      raise exception 'quantity must be positive for medicine %', v_medicine_id;
    end if;

    select selling_price, gst_percent into v_unit_price, v_gst_percent
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id and is_active;

    if v_unit_price is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    -- Lock the batch row so concurrent sales can't oversell it.
    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id
    for update;

    if v_batch_qty is null then
      raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
    end if;

    if v_batch_qty < v_quantity then
      raise exception 'insufficient stock in batch %: have %, need %',
        v_batch_id, v_batch_qty, v_quantity;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - v_quantity
    where id = v_batch_id;

    insert into public.sale_items (
      sale_id, medicine_id, batch_id, quantity, unit_price, gst_percent
    ) values (
      v_sale_id, v_medicine_id, v_batch_id, v_quantity, v_unit_price, v_gst_percent
    );

    v_line_total := v_quantity * v_unit_price;
    v_line_gst := round(v_line_total * v_gst_percent / 100, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);
  end loop;

  if p_discount_amount > (v_subtotal + v_cgst + v_sgst) then
    raise exception 'discount cannot exceed the sale subtotal and tax';
  end if;

  v_total := v_subtotal - p_discount_amount + v_cgst + v_sgst;

  update public.sales
  set subtotal = v_subtotal,
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = v_total,
      amount_paid = p_amount_paid
  where id = v_sale_id;

  v_credit_amount := v_total - p_amount_paid;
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
