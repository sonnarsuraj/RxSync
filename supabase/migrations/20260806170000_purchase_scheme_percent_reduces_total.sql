-- Bug: scheme_percent (Sch %) was captured on every purchase line and shown
-- in the UI, but never actually applied to the invoice total or the stock's
-- cost basis — only discount_percent (Dis %) reduced either figure. The
-- previous fix's own migration explicitly documented this as a deliberate
-- choice: "scheme_percent... was never used in the invoice's own total/
-- taxable-value math either... netting it out here would invent a discount
-- that was never actually money-equivalent." That assumption is now proven
-- wrong by a real supplier invoice (Ayush Enterprises, standard Marg ERP
-- format — a very common distributor billing software in this market):
-- Sch % is a second, real discount applied AFTER Dis %, compounding, that
-- genuinely reduces what's paid. Reported by a store owner (via Suraj) whose
-- Tally reconciliation didn't match RxSync's purchase total by ₹577.50 —
-- traced precisely to two causes: a one-off unit-cost data-entry mistake on
-- their end (not a bug), plus this ₹231 gap from Sch % being ignored here.
--
-- Verified the exact formula against that real invoice before writing this:
-- qty * unit_cost * (1 - discount%/100) * (1 - scheme%/100) reproduces the
-- real invoice's per-line amount and grand total, to the rupee.
--
-- Fix: apply scheme_percent as a second compounding discount everywhere
-- discount_percent already applies — the invoice total/taxable value AND
-- the stock's cost basis (purchase_price), for the same reason discount_percent
-- was added to the cost basis in 20260803150000: a real discount not
-- reflected in COGS silently overstates margin (or, as reported this time,
-- silently overstates cost when the missing piece compounds the other way —
-- either direction, the fix is the same: cost must reflect money actually
-- paid).
--
-- Both create_purchase and update_purchase reproduced in full per this
-- project's established convention for these two functions — diffed against
-- 20260806160000_purchase_price_ignores_free_quantity.sql, the only changes
-- are inserting `* (1 - (v_scheme_percent / 100))` after every existing
-- `* (1 - (v_discount_percent / 100))`.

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
  v_existing_qty int;
  v_existing_cost numeric(10,2);
  v_total_qty_to_add int;
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_line_total_inclusive numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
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

  if not exists (select 1 from public.suppliers where id = p_supplier_id and store_id = p_store_id) then
    raise exception 'supplier % not found for this store', p_supplier_id;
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

    select id, quantity_on_hand, purchase_price into v_batch_id, v_existing_qty, v_existing_cost
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      if v_existing_qty + v_total_qty_to_add <= 0 then
        raise exception 'cannot add a net zero quantity to existing batch % for medicine %', v_batch_no, v_medicine_id;
      end if;

      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_total_qty_to_add,
          purchase_price = round(
            (v_existing_qty * v_existing_cost + v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100)))
            / nullif(v_existing_qty + v_total_qty_to_add, 0),
            2
          ),
          expiry_date = v_expiry_date,
          mrp = v_mrp
      where id = v_batch_id;
    else
      if v_total_qty_to_add <= 0 then
        raise exception 'cannot create new batch % for medicine % with zero or negative quantity', v_batch_no, v_medicine_id;
      end if;

      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price, mrp
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_total_qty_to_add,
        round((v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100))) / v_total_qty_to_add, 2), v_mrp
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, free_quantity, unit_cost, mrp, discount_percent, scheme_percent, gst_percent
    ) values (
      v_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_cost, v_mrp, v_discount_percent, v_scheme_percent, v_gst_percent
    );

    if p_is_gst_inclusive then
      v_line_total_inclusive := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100));
      v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
      v_line_gst := v_line_total_inclusive - v_line_taxable_value;
    else
      v_line_taxable_value := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100));
      v_line_gst := v_line_taxable_value * (v_gst_percent / 100);
      v_line_total_inclusive := v_line_taxable_value + v_line_gst;
    end if;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  v_total := round(v_total, 2);
  v_cgst := round(v_cgst, 2);
  v_sgst := round(v_sgst, 2);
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
  v_existing_qty int;
  v_existing_cost numeric(10,2);
  v_total_qty_to_add int;
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_line_total_inclusive numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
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

  if not exists (select 1 from public.suppliers where id = p_supplier_id and store_id = p_store_id) then
    raise exception 'supplier % not found for this store', p_supplier_id;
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

    select id, quantity_on_hand, purchase_price into v_batch_id, v_existing_qty, v_existing_cost
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      if v_existing_qty + v_total_qty_to_add <= 0 then
        raise exception 'cannot add a net zero quantity to existing batch % for medicine %', v_batch_no, v_medicine_id;
      end if;

      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_total_qty_to_add,
          purchase_price = round(
            (v_existing_qty * v_existing_cost + v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100)))
            / nullif(v_existing_qty + v_total_qty_to_add, 0),
            2
          ),
          expiry_date = v_expiry_date,
          mrp = v_mrp
      where id = v_batch_id;
    else
      if v_total_qty_to_add <= 0 then
        raise exception 'cannot create new batch % for medicine % with zero or negative quantity', v_batch_no, v_medicine_id;
      end if;

      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price, mrp
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_total_qty_to_add,
        round((v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100))) / v_total_qty_to_add, 2), v_mrp
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, free_quantity, unit_cost, mrp, discount_percent, scheme_percent, gst_percent
    ) values (
      p_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_cost, v_mrp, v_discount_percent, v_scheme_percent, v_gst_percent
    );

    if p_is_gst_inclusive then
      v_line_total_inclusive := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100));
      v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
      v_line_gst := v_line_total_inclusive - v_line_taxable_value;
    else
      v_line_taxable_value := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)) * (1 - (v_scheme_percent / 100));
      v_line_gst := v_line_taxable_value * (v_gst_percent / 100);
      v_line_total_inclusive := v_line_taxable_value + v_line_gst;
    end if;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  v_total := round(v_total, 2);
  v_cgst := round(v_cgst, 2);
  v_sgst := round(v_sgst, 2);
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

-- Backfill: every existing batch with purchase_items history that used a
-- nonzero scheme_percent was costed without netting it out. Recompute the
-- same true weighted average as the prior backfill, now also multiplying by
-- (1 - scheme_percent/100) per contributing row.
with batch_totals as (
  select
    pi.batch_id,
    sum(pi.quantity * pi.unit_cost * (1 - (pi.discount_percent / 100)) * (1 - (pi.scheme_percent / 100))) as total_paid,
    sum(pi.quantity + pi.free_quantity) as total_units
  from public.purchase_items pi
  group by pi.batch_id
)
update public.medicine_batches mb
set purchase_price = round(bt.total_paid / bt.total_units, 2)
from batch_totals bt
where mb.id = bt.batch_id
  and bt.total_units > 0;
