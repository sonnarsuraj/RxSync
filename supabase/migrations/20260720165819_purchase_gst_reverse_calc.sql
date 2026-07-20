-- Track GST on purchases the same way sales already do: unit_cost is treated
-- as GST-inclusive, and taxable value / CGST / SGST are back-calculated per
-- line from each medicine's gst_percent (mirrors create_sale's reverse calc).

alter table purchase_items
  add column if not exists gst_percent numeric(5, 2) not null default 0;

alter table purchases
  add column if not exists subtotal numeric(12, 2) not null default 0,
  add column if not exists cgst_amount numeric(12, 2) not null default 0,
  add column if not exists sgst_amount numeric(12, 2) not null default 0;

-- Backfill existing rows best-effort: historical purchases didn't capture a
-- per-line GST rate, so use each medicine's current gst_percent as the
-- closest available approximation.
update purchase_items pi
set gst_percent = m.gst_percent
from medicines m
where pi.medicine_id = m.id and pi.gst_percent = 0;

with line_totals as (
  select
    pi.purchase_id,
    sum(pi.line_total) as inclusive_total,
    sum(pi.line_total - pi.line_total / (1 + pi.gst_percent / 100)) as gst_total
  from purchase_items pi
  group by pi.purchase_id
)
update purchases p
set subtotal = round(lt.inclusive_total - lt.gst_total, 2),
    cgst_amount = round(lt.gst_total / 2, 2),
    sgst_amount = round(lt.gst_total / 2, 2)
from line_totals lt
where p.id = lt.purchase_id;

-- create_purchase and update_purchase previously took an explicit p_total
-- (client-computed, and inconsistent with line-level discounts). Both now
-- compute subtotal/cgst/sgst/total server-side from the items themselves,
-- matching create_sale's "never trust client-supplied totals" approach, so
-- the parameter is dropped rather than left unused.
drop function if exists public.create_purchase(bigint, bigint, text, date, jsonb, numeric);
drop function if exists public.update_purchase(bigint, bigint, bigint, text, date, jsonb, numeric);

create function public.create_purchase(
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date,
  p_items jsonb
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
  v_batch_id bigint;
  v_total_qty_to_add int;
  v_line_total_inclusive numeric(12,2);
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric(12,2) := 0;
  v_sgst numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  insert into public.purchases (
    store_id, supplier_id, invoice_number, purchase_date, user_id
  ) values (
    p_store_id, p_supplier_id, p_invoice_number, p_purchase_date, (select auth.uid())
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

    v_total_qty_to_add := v_quantity + v_free_quantity;

    select gst_percent into v_gst_percent
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id;

    if v_gst_percent is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    select id into v_batch_id
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_total_qty_to_add,
          purchase_price = v_unit_cost,
          expiry_date = v_expiry_date,
          mrp = v_mrp
      where id = v_batch_id;
    else
      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price, mrp
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_total_qty_to_add, v_unit_cost, v_mrp
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, free_quantity, unit_cost, mrp, discount_percent, scheme_percent, gst_percent
    ) values (
      v_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_cost, v_mrp, v_discount_percent, v_scheme_percent, v_gst_percent
    );

    -- Reverse GST calculation: unit_cost is treated as GST-inclusive, same as create_sale.
    v_line_total_inclusive := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  update public.purchases
  set subtotal = round(v_subtotal, 2),
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = round(v_total, 2)
  where id = v_purchase_id;

  return v_purchase_id;
end;
$$;

create function public.update_purchase(
  p_purchase_id bigint,
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date,
  p_items jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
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
  v_batch_id bigint;
  v_total_qty_to_add int;
  v_line_total_inclusive numeric(12,2);
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric(12,2) := 0;
  v_sgst numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  perform public.reverse_purchase_stock(p_purchase_id);
  delete from public.purchase_items where purchase_id = p_purchase_id;

  update public.purchases
  set supplier_id = p_supplier_id,
      invoice_number = p_invoice_number,
      purchase_date = p_purchase_date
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

    v_total_qty_to_add := v_quantity + v_free_quantity;

    select gst_percent into v_gst_percent
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id;

    if v_gst_percent is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    select id into v_batch_id
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_total_qty_to_add,
          purchase_price = v_unit_cost,
          expiry_date = v_expiry_date,
          mrp = v_mrp
      where id = v_batch_id;
    else
      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price, mrp
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_total_qty_to_add, v_unit_cost, v_mrp
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, free_quantity, unit_cost, mrp, discount_percent, scheme_percent, gst_percent
    ) values (
      p_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_cost, v_mrp, v_discount_percent, v_scheme_percent, v_gst_percent
    );

    v_line_total_inclusive := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  update public.purchases
  set subtotal = round(v_subtotal, 2),
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = round(v_total, 2)
  where id = p_purchase_id;

end;
$$;
