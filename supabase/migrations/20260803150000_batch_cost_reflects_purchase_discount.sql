-- Bug fix: medicine_batches.purchase_price was always set to the raw, pre-
-- discount unit_cost entered on the purchase form — the line's Dis % (trade/
-- cash discount) reduced the purchase invoice's own subtotal/total (see the
-- v_line_total_inclusive/v_line_taxable_value math below, unchanged here) but
-- was NEVER carried into the batch's stored cost basis. Gross Profit reads
-- that stored purchase_price as COGS, so every purchase-line discount was
-- silently swallowed instead of showing up as extra margin when the stock
-- sold — reported by the store owner while editing a purchase with a 10%
-- line discount and noticing it wasn't reflected anywhere downstream.
--
-- Fix: store purchase_price net of discount_percent, i.e. what was actually
-- paid per unit. scheme_percent is deliberately left untouched — it was never
-- used in the invoice's own total/taxable-value math either (this system
-- represents scheme/free goods via free_quantity, not a further price cut),
-- so treating it as a further cost reduction here would invent a discount
-- that was never actually money-equivalent.
--
-- Both create_purchase and update_purchase are reproduced in full (not just
-- the changed lines) per the project's own documented lesson: a partial
-- CREATE OR REPLACE here has previously dropped unrelated logic added by a
-- later migration. Diffed line-by-line against the previous full bodies in
-- 20260721104348_pack_hierarchy_gst_toggle_customer_area.sql — the only
-- change in each is the two `purchase_price = ...` assignments.

create or replace function public.create_purchase(
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date,
  p_items jsonb,
  p_amount_paid numeric default null,
  p_is_gst_inclusive boolean default true
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_purchase_id bigint;
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_no text;
  v_expiry_date date;
  v_quantity int;
  v_free_quantity int;
  v_mrp numeric(10,2);
  v_discount_percent numeric(5,2);
  v_scheme_percent numeric(5,2);
  v_unit_cost numeric(10,2);
  v_gst_percent numeric(5,2);
  v_medicine_exists boolean;
  v_batch_id bigint;
  v_total_qty_to_add int;
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_line_total_inclusive numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric(12,2) := 0;
  v_sgst numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_amount_paid numeric(12,2);
  v_payable numeric(12,2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  insert into public.purchases (
    store_id, supplier_id, invoice_number, purchase_date, user_id, is_gst_inclusive
  ) values (
    p_store_id, p_supplier_id, p_invoice_number, p_purchase_date, (select auth.uid()), p_is_gst_inclusive
  )
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicineId')::bigint;
    v_batch_no := v_item ->> 'batchNo';
    v_expiry_date := (v_item ->> 'expiryDate')::date;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'freeQuantity')::integer, 0);
    v_mrp := coalesce((v_item ->> 'mrp')::numeric, 0);
    v_discount_percent := coalesce((v_item ->> 'discountPercent')::numeric, 0);
    v_scheme_percent := coalesce((v_item ->> 'schemePercent')::numeric, 0);
    v_unit_cost := (v_item ->> 'unitCost')::numeric;
    v_gst_percent := coalesce((v_item ->> 'gstPercent')::numeric, 0);

    v_total_qty_to_add := v_quantity + v_free_quantity;

    select exists(
      select 1 from public.medicines where id = v_medicine_id and store_id = p_store_id
    ) into v_medicine_exists;

    if not v_medicine_exists then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    select id into v_batch_id
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_total_qty_to_add,
          purchase_price = v_unit_cost * (1 - (v_discount_percent / 100)),
          expiry_date = v_expiry_date,
          mrp = v_mrp
      where id = v_batch_id;
    else
      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price, mrp
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_total_qty_to_add,
        v_unit_cost * (1 - (v_discount_percent / 100)), v_mrp
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, free_quantity, unit_cost, mrp, discount_percent, scheme_percent, gst_percent
    ) values (
      v_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_cost, v_mrp, v_discount_percent, v_scheme_percent, v_gst_percent
    );

    if p_is_gst_inclusive then
      v_line_total_inclusive := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100));
      v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
      v_line_gst := v_line_total_inclusive - v_line_taxable_value;
    else
      v_line_taxable_value := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100));
      v_line_gst := v_line_taxable_value * (v_gst_percent / 100);
      v_line_total_inclusive := v_line_taxable_value + v_line_gst;
    end if;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  v_total := round(v_total, 2);
  v_amount_paid := coalesce(p_amount_paid, v_total);

  if v_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;
  if v_amount_paid > v_total then
    raise exception 'amount paid cannot exceed the purchase total';
  end if;

  update public.purchases
  set subtotal = round(v_subtotal, 2),
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = v_total,
      amount_paid = v_amount_paid
  where id = v_purchase_id;

  v_payable := v_total - v_amount_paid;
  if v_payable > 0 then
    insert into public.supplier_payable_transactions (
      store_id, supplier_id, purchase_id, type, amount, created_by
    ) values (
      p_store_id, p_supplier_id, v_purchase_id, 'purchase_payable', v_payable, (select auth.uid())
    );
  end if;

  return v_purchase_id;
end;
$$;

create or replace function public.update_purchase(
  p_purchase_id bigint,
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date,
  p_items jsonb,
  p_amount_paid numeric default null,
  p_is_gst_inclusive boolean default true
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_old_supplier_id bigint;
  v_old_payable numeric(12,2);
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_no text;
  v_expiry_date date;
  v_quantity int;
  v_free_quantity int;
  v_mrp numeric(10,2);
  v_discount_percent numeric(5,2);
  v_scheme_percent numeric(5,2);
  v_unit_cost numeric(10,2);
  v_gst_percent numeric(5,2);
  v_medicine_exists boolean;
  v_batch_id bigint;
  v_total_qty_to_add int;
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_line_total_inclusive numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric(12,2) := 0;
  v_sgst numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_amount_paid numeric(12,2);
  v_payable numeric(12,2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  select supplier_id into v_old_supplier_id
  from public.purchases
  where id = p_purchase_id and store_id = p_store_id;

  select coalesce(sum(amount), 0) into v_old_payable
  from public.supplier_payable_transactions
  where purchase_id = p_purchase_id;

  if v_old_payable <> 0 then
    insert into public.supplier_payable_transactions (
      store_id, supplier_id, purchase_id, type, amount, note, created_by
    ) values (
      p_store_id, v_old_supplier_id, p_purchase_id, 'adjustment', -v_old_payable,
      'Purchase edited — reversing previous payable amount', (select auth.uid())
    );
  end if;

  perform public.reverse_purchase_stock(p_purchase_id);
  delete from public.purchase_items where purchase_id = p_purchase_id;

  update public.purchases
  set supplier_id = p_supplier_id,
      invoice_number = p_invoice_number,
      purchase_date = p_purchase_date,
      is_gst_inclusive = p_is_gst_inclusive
  where id = p_purchase_id and store_id = p_store_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicineId')::bigint;
    v_batch_no := v_item ->> 'batchNo';
    v_expiry_date := (v_item ->> 'expiryDate')::date;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'freeQuantity')::integer, 0);
    v_mrp := coalesce((v_item ->> 'mrp')::numeric, 0);
    v_discount_percent := coalesce((v_item ->> 'discountPercent')::numeric, 0);
    v_scheme_percent := coalesce((v_item ->> 'schemePercent')::numeric, 0);
    v_unit_cost := (v_item ->> 'unitCost')::numeric;
    v_gst_percent := coalesce((v_item ->> 'gstPercent')::numeric, 0);

    v_total_qty_to_add := v_quantity + v_free_quantity;

    select exists(
      select 1 from public.medicines where id = v_medicine_id and store_id = p_store_id
    ) into v_medicine_exists;

    if not v_medicine_exists then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    select id into v_batch_id
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_total_qty_to_add,
          purchase_price = v_unit_cost * (1 - (v_discount_percent / 100)),
          expiry_date = v_expiry_date,
          mrp = v_mrp
      where id = v_batch_id;
    else
      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price, mrp
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_total_qty_to_add,
        v_unit_cost * (1 - (v_discount_percent / 100)), v_mrp
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, free_quantity, unit_cost, mrp, discount_percent, scheme_percent, gst_percent
    ) values (
      p_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_cost, v_mrp, v_discount_percent, v_scheme_percent, v_gst_percent
    );

    if p_is_gst_inclusive then
      v_line_total_inclusive := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100));
      v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
      v_line_gst := v_line_total_inclusive - v_line_taxable_value;
    else
      v_line_taxable_value := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100));
      v_line_gst := v_line_taxable_value * (v_gst_percent / 100);
      v_line_total_inclusive := v_line_taxable_value + v_line_gst;
    end if;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  v_total := round(v_total, 2);
  v_amount_paid := coalesce(p_amount_paid, v_total);

  if v_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;
  if v_amount_paid > v_total then
    raise exception 'amount paid cannot exceed the purchase total';
  end if;

  update public.purchases
  set subtotal = round(v_subtotal, 2),
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = v_total,
      amount_paid = v_amount_paid
  where id = p_purchase_id;

  v_payable := v_total - v_amount_paid;
  if v_payable > 0 then
    insert into public.supplier_payable_transactions (
      store_id, supplier_id, purchase_id, type, amount, created_by
    ) values (
      p_store_id, p_supplier_id, p_purchase_id, 'purchase_payable', v_payable, (select auth.uid())
    );
  end if;

end;
$$;

-- Backfill: existing batches were stocked under the buggy version above, so
-- their stored purchase_price is still the pre-discount unit cost. Recompute
-- from each batch's most recent contributing purchase_items row (matching
-- the "last restock wins" semantics the RPCs above have always used) rather
-- than leaving old data silently wrong until the next edit/restock touches it.
-- Batches with no purchase_items row (opening-stock imports, manual stock
-- adjustments) are untouched — they were never subject to this bug, since
-- their cost comes from a direct Purchase Rate entry, not unit_cost/discount.
with latest_item as (
  select distinct on (pi.batch_id)
    pi.batch_id,
    pi.unit_cost,
    pi.discount_percent
  from public.purchase_items pi
  join public.purchases p on p.id = pi.purchase_id
  order by pi.batch_id, p.purchase_date desc, p.id desc, pi.id desc
)
update public.medicine_batches mb
set purchase_price = round(li.unit_cost * (1 - (li.discount_percent / 100)), 2)
from latest_item li
where mb.id = li.batch_id;
