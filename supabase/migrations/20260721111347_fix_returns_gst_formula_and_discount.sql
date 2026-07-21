-- Fix two real bugs found auditing Phase 3 (credit notes) after Phase 4 shipped:
--
-- 1. create_purchase_return always treated purchase_items.unit_cost as
--    GST-inclusive when computing the credit amount. Phase 4 added
--    purchases.is_gst_inclusive (a purchase can be recorded exclusive-of-GST,
--    tax added on top) — a return against an exclusive purchase was
--    under-crediting the supplier by the GST portion, since unit_cost alone
--    isn't the full paid-per-unit amount in that mode.
--
-- 2. create_sale_return always treated sale_items.unit_price as GST-inclusive.
--    Any sale before 2026-07-16 was created by the pre-reverse-calc
--    create_sale, which treated unit_price as EXCLUSIVE (tax added on top,
--    see brain.md) — a return against one of those old sales was similarly
--    under-refunding the customer. brain.md/SPECS.md claimed returns
--    "sidestep" this ambiguity; that claim was wrong, this is the actual fix.
--    Sales have no stored inclusive/exclusive flag (unlike purchases), so
--    this branches on sale_date vs. the 2026-07-16 cutover instead.
--
-- Also fixes a related gap: create_sale_return never prorated the sale's
-- own overall discount_amount (a flat rupee discount applied once at
-- checkout, on top of any per-line discount_percent) into the refund — a
-- return against a sale that used a checkout-level discount was over-
-- refunding relative to what the customer actually paid. Reconstructed
-- from what's already stored: pre-discount total = sales.total +
-- sales.discount_amount (true in both the old and new create_sale formulas,
-- since discount_amount was always a single flat subtraction to reach the
-- final total either way), so discount_ratio = discount_amount /
-- (total + discount_amount) applies uniformly regardless of which formula
-- produced the original numbers.

create or replace function public.create_sale_return(
  p_store_id bigint,
  p_sale_id bigint,
  p_items jsonb,
  p_reason text default null
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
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

  v_is_old_era := v_sale_date < '2026-07-16'::date;
  v_discount_ratio := case
    when (v_sale_total + v_sale_discount_amount) > 0
    then v_sale_discount_amount / (v_sale_total + v_sale_discount_amount)
    else 0
  end;

  select 'RET-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_return_number
  from public.sale_returns
  where store_id = p_store_id and return_date::date = current_date;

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

    select medicine_id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent
    into v_medicine_id, v_batch_id, v_orig_quantity, v_orig_free_quantity, v_unit_price, v_discount_percent, v_gst_percent
    from public.sale_items
    where id = v_sale_item_id and sale_id = p_sale_id;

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

    -- Full value actually paid for the whole original line (pre-return-
    -- proration), correctly interpreting unit_price per the era it was sold in.
    if v_is_old_era then
      v_raw_taxable := v_orig_quantity * v_unit_price * (1 - v_discount_percent / 100);
      v_raw_full_value := v_raw_taxable * (1 + v_gst_percent / 100);
    else
      v_raw_full_value := v_orig_quantity * v_unit_price * (1 - v_discount_percent / 100);
    end if;

    -- Prorate the sale's overall checkout-level discount, then prorate again
    -- for the fraction of the line actually being returned.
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
$$;

create or replace function public.create_purchase_return(
  p_store_id bigint,
  p_purchase_id bigint,
  p_items jsonb,
  p_reason text default null
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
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

  select 'PRET-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_return_number
  from public.purchase_returns
  where store_id = p_store_id and return_date::date = current_date;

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

    select medicine_id, batch_id, quantity, free_quantity, unit_cost, discount_percent, gst_percent
    into v_medicine_id, v_batch_id, v_orig_quantity, v_orig_free_quantity, v_unit_cost, v_discount_percent, v_gst_percent
    from public.purchase_items
    where id = v_purchase_item_id and purchase_id = p_purchase_id;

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

    -- Full value actually paid for the whole original line, correctly
    -- interpreting unit_cost per this purchase's own inclusive/exclusive mode.
    if v_purchase_is_gst_inclusive then
      v_raw_full_value := v_orig_quantity * v_unit_cost * (1 - v_discount_percent / 100);
    else
      v_raw_taxable := v_orig_quantity * v_unit_cost * (1 - v_discount_percent / 100);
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
$$;
