-- Whole-app audit (2026-08-03) found two real gaps in create_purchase/
-- update_purchase, fixed together since they touch the same loop:
--
-- 1. When a purchase line's (medicine_id, batch_no) matched an existing
--    batch — whether from an earlier line in the same invoice or a prior
--    purchase restocking the same lot — purchase_price was flatly
--    overwritten by whichever line processed last, discarding any other
--    line's/purchase's cost contribution entirely instead of blending them.
--    Two lines for the same batch at different costs (e.g. a regular line +
--    a scheme line) ended up reporting COGS from only the last-written cost.
--    Fixed with a quantity-weighted average of the batch's pre-existing
--    (quantity_on_hand, purchase_price) against the newly-added quantity's
--    net cost — matching how this codebase already treats quantity_on_hand
--    itself (accumulated, not overwritten), just extended to purchase_price.
--    Deliberately keeps the existing convention of weighting by *total*
--    quantity added (paid + free) rather than diluting further by free
--    quantity specifically — that would be a different design question this
--    pass didn't raise, so it isn't silently changed here.
-- 2. Same double-rounding pattern already fixed in create_sale: CGST/SGST
--    were rounded per-line-half inside the loop, compounding paisa-level
--    drift across many-line invoices. Now accumulated unrounded through the
--    loop and rounded exactly once before being stored.
--
-- Also adds public.update_purchase_metadata: a separate, narrow RPC for
-- fixing a purchase's invoice number/date/supplier WITHOUT touching items or
-- stock at all. update_purchase's existing behavior (always reverse stock,
-- delete every purchase_item, and reinsert from the submitted list) makes
-- fixing a plain typo on an old purchase impossible once any of its stock
-- has sold — reverse_purchase_stock raises once quantity_on_hand can't cover
-- the reversal. The safe fix for that specific pain point is a dedicated
-- metadata-only path, not teaching update_purchase to guess whether the
-- submitted item list "really" changed — a same-array-or-not comparison
-- inside a money-critical RPC is exactly the kind of subtle-bug risk this
-- session's other fixes have been closing, not a place to introduce one.
--
-- Self-review catches, applied to all three functions below:
-- 3. p_supplier_id was never checked against p_store_id (same class of gap
--    fixed in create_sale for p_customer_id this same session) — a
--    SECURITY DEFINER function with no ownership check lets any
--    authenticated caller post a payable transaction against another
--    store's supplier. Now rejected up front in all three functions.
-- 4. The new quantity-weighted purchase_price blend divides by
--    `v_existing_qty + v_total_qty_to_add`. Both purchaseItemSchema's
--    quantity/freeQuantity allow 0 (a legitimate pure-free-scheme line), so
--    a zero-quantity line landing on a batch whose quantity_on_hand is also
--    currently 0 drives that denominator to 0 — nullif() stops it from
--    raising a division-by-zero, but the resulting NULL then violates
--    medicine_batches.purchase_price's NOT NULL constraint, a confusing
--    failure with no indication of the actual cause. This exact failure
--    mode didn't exist before this session (the old code overwrote
--    purchase_price unconditionally, no division involved) — now guarded
--    explicitly with a clear error instead.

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
            (v_existing_qty * v_existing_cost + v_total_qty_to_add * (v_unit_cost * (1 - (v_discount_percent / 100))))
            / nullif(v_existing_qty + v_total_qty_to_add, 0),
            2
          ),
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
            (v_existing_qty * v_existing_cost + v_total_qty_to_add * (v_unit_cost * (1 - (v_discount_percent / 100))))
            / nullif(v_existing_qty + v_total_qty_to_add, 0),
            2
          ),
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

-- Metadata-only edit: fixes invoice_number/purchase_date/supplier_id without
-- touching items, stock, or GST — safe to call even when this purchase's
-- stock has already partly sold (unlike update_purchase, which always
-- reverses stock first and fails in that situation).
create or replace function public.update_purchase_metadata(
  p_purchase_id bigint,
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_old_supplier_id bigint;
  v_old_payable numeric(12,2);
  v_total numeric(12,2);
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

  select total, amount_paid into v_total, v_amount_paid
  from public.purchases
  where id = p_purchase_id and store_id = p_store_id;

  if v_total is null then
    raise exception 'purchase % not found for this store', p_purchase_id;
  end if;

  select supplier_id into v_old_supplier_id
  from public.purchases
  where id = p_purchase_id and store_id = p_store_id;

  -- Only the supplier can actually change here (invoice_number/purchase_date
  -- don't affect money) — if it did, the payable owed moves to a different
  -- supplier, so reverse the old supplier's posting and re-post to the new
  -- one, exactly like update_purchase already does for the full-edit case.
  if p_supplier_id <> v_old_supplier_id then
    select coalesce(sum(amount), 0) into v_old_payable
    from public.supplier_payable_transactions
    where purchase_id = p_purchase_id;

    if v_old_payable <> 0 then
      insert into public.supplier_payable_transactions (
        store_id, supplier_id, purchase_id, type, amount, note, created_by
      ) values (
        p_store_id, v_old_supplier_id, p_purchase_id, 'adjustment', -v_old_payable,
        'Purchase supplier changed — reversing previous payable amount', (select auth.uid())
      );
    end if;

    v_payable := v_total - v_amount_paid;
    if v_payable > 0 then
      insert into public.supplier_payable_transactions (
        store_id, supplier_id, purchase_id, type, amount, created_by
      ) values (
        p_store_id, p_supplier_id, p_purchase_id, 'purchase_payable', v_payable, (select auth.uid())
      );
    end if;
  end if;

  update public.purchases
  set supplier_id = p_supplier_id,
      invoice_number = p_invoice_number,
      purchase_date = p_purchase_date
  where id = p_purchase_id and store_id = p_store_id;
end;
$$;
