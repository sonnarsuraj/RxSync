-- Bug: a purchase line's free_quantity was added to medicine_batches.
-- quantity_on_hand correctly, but purchase_price was computed from
-- unit_cost/discount_percent alone, applied uniformly across ALL units
-- received (paid + free) instead of spreading only the amount actually PAID
-- across those units. Getting 5 units paid + 1 free (pay for 5, receive 6)
-- costs the store unit_cost*(1-discount)*5 total — but the old code stored
-- that per-paid-unit rate as the cost of *every* unit in the batch,
-- overstating COGS by exactly the free unit's value the moment any of that
-- stock sells. Reported directly by a store owner (via Suraj) who noticed a
-- purchase with free units showing a loss it shouldn't have.
--
-- This was a known, deliberately-deferred gap, not a fresh discovery — see
-- 20260803170000_harden_purchase_rpcs.sql's own comment: "Deliberately keeps
-- the existing convention of weighting by *total* quantity added (paid +
-- free) rather than diluting further by free quantity specifically — that
-- would be a different design question this pass didn't raise." That
-- question is now resolved: free stock must cost ₹0, not the paid rate.
--
-- Fix: a purchase line's cost CONTRIBUTION is `quantity * unit_cost *
-- (1 - discount/100)` — the actual money paid, using the paid quantity only
-- (not quantity+free_quantity) — while the unit count it gets spread across
-- for averaging purposes stays `quantity + free_quantity` (all physical
-- units received). A pure-free line (quantity=0, free_quantity>0, e.g. a
-- distinct bonus item on the invoice) correctly contributes ₹0 cost.
--
-- Both create_purchase and update_purchase reproduced in full per this
-- project's own documented lesson for these two functions specifically (see
-- 20260803150000's header) — a partial CREATE OR REPLACE here has
-- previously dropped unrelated logic added by a later migration. Diffed
-- line-by-line against 20260803170000_harden_purchase_rpcs.sql — the only
-- changes are the two purchase_price computations per function, plus a new
-- zero-quantity guard on the brand-new-batch path (needed now that it does
-- its own division, mirroring the guard the existing-batch path already had).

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
            (v_existing_qty * v_existing_cost + v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)))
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
        round((v_quantity * v_unit_cost * (1 - (v_discount_percent / 100))) / v_total_qty_to_add, 2), v_mrp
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
            (v_existing_qty * v_existing_cost + v_quantity * v_unit_cost * (1 - (v_discount_percent / 100)))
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
        round((v_quantity * v_unit_cost * (1 - (v_discount_percent / 100))) / v_total_qty_to_add, 2), v_mrp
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

-- Backfill: every existing batch with purchase_items history was costed
-- under the buggy formula. Recompute purchase_price as a true weighted
-- average across ALL of that batch's contributing purchase_items rows —
-- SUM(actually paid) / SUM(paid + free units received) — which is
-- mathematically equivalent to (and simpler than replaying) the sequential
-- per-line blend the RPCs perform, since a weighted average doesn't depend
-- on the order contributions were added. Selling stock never changes a
-- batch's average cost, so this is safe to run regardless of how much of
-- each batch has already sold. Purchase returns don't need separate
-- handling either — a return credits proportionally to the batch's own
-- average cost, so it removes units at exactly that average and leaves the
-- average of what remains unchanged. Batches with no purchase_items row
-- (opening-stock imports, manual stock adjustments) are untouched — their
-- cost never came from unit_cost/discount_percent/free_quantity math.
with batch_totals as (
  select
    pi.batch_id,
    sum(pi.quantity * pi.unit_cost * (1 - (pi.discount_percent / 100))) as total_paid,
    sum(pi.quantity + pi.free_quantity) as total_units
  from public.purchase_items pi
  group by pi.batch_id
)
update public.medicine_batches mb
set purchase_price = round(bt.total_paid / bt.total_units, 2)
from batch_totals bt
where mb.id = bt.batch_id
  and bt.total_units > 0;
