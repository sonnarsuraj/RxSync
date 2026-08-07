-- Closes a real authorization gap found during a QA pass: create_purchase,
-- update_purchase, and delete_purchase are SECURITY DEFINER (bypass RLS by
-- design) and only ever verified the caller belongs to the target store —
-- never that their role is allowed to touch purchases at all. Every other
-- layer (the UI's page redirect, RLS on purchases/purchase_items/
-- medicine_batches, and the sibling create_purchase_return/adjust_stock
-- RPCs) already restricts purchase management to owner/pharmacist via
-- private.can_edit_inventory() — these three were the only RPCs missing it,
-- letting any authenticated store user (accountant/staff included) call
-- them directly and bypass the UI entirely. Verified live before writing
-- this fix: created and deleted a real purchase as both an accountant and a
-- staff profile via a direct RPC call.
--
-- Deliberately NOT applied to create_sale_return: sale returns, like
-- create_sale itself, have no role restriction anywhere in this app (the
-- invoice page's "Return Items" button and create_sale carry no role check)
-- — that's the correct, existing design for counter/POS operations, not a
-- gap. Only purchase-side RPCs are being changed here.
--
-- Also drops the two older, now-fully-superseded overloads each of
-- create_purchase/update_purchase accumulated over past migrations that
-- changed their parameter list via CREATE OR REPLACE (which only replaces a
-- function with the exact same signature — a changed param list creates a
-- new, separate overload instead of replacing the old one). Confirmed via
-- PostgREST that these were never actually reachable through the app's REST
-- API (PostgREST refuses to resolve any parameter subset as ambiguous,
-- since the current 7/8-arg overload is always also a candidate via its
-- defaults) — but they're still real dead weight in the schema, missing
-- every fix (scheme_percent, free_quantity cost dilution, supplier
-- ownership check, and now this role check) that's landed on the current
-- signature since. Dropping them removes any risk from a future change to
-- PostgREST's resolution behavior or a direct-Postgres access path.
--
-- Each function body below is otherwise byte-for-byte identical to what's
-- currently live (pulled via pg_get_functiondef and diffed before writing
-- this file) except for the single inserted role-check block — nothing
-- about the GST/discount/scheme/free-quantity math changed.

drop function if exists public.create_purchase(bigint, bigint, text, date, jsonb);
drop function if exists public.create_purchase(bigint, bigint, text, date, jsonb, numeric);
drop function if exists public.update_purchase(bigint, bigint, bigint, text, date, jsonb);
drop function if exists public.update_purchase(bigint, bigint, bigint, text, date, jsonb, numeric);

CREATE OR REPLACE FUNCTION public.create_purchase(p_store_id bigint, p_supplier_id bigint, p_invoice_number text, p_purchase_date date, p_items jsonb, p_amount_paid numeric DEFAULT NULL::numeric, p_is_gst_inclusive boolean DEFAULT true)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  if not (select private.can_edit_inventory()) then
    raise exception 'not authorized to create purchases for this store';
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
$function$;

CREATE OR REPLACE FUNCTION public.update_purchase(p_purchase_id bigint, p_store_id bigint, p_supplier_id bigint, p_invoice_number text, p_purchase_date date, p_items jsonb, p_amount_paid numeric DEFAULT NULL::numeric, p_is_gst_inclusive boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  if not (select private.can_edit_inventory()) then
    raise exception 'not authorized to update purchases for this store';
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
$function$;

CREATE OR REPLACE FUNCTION public.delete_purchase(p_purchase_id bigint, p_store_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_reversal record;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  if not (select private.can_edit_inventory()) then
    raise exception 'not authorized to delete purchases for this store';
  end if;

  for v_reversal in
    select supplier_id, sum(amount) as amt
    from public.supplier_payable_transactions
    where purchase_id = p_purchase_id
    group by supplier_id
  loop
    if v_reversal.amt <> 0 then
      insert into public.supplier_payable_transactions (
        store_id, supplier_id, purchase_id, type, amount, note, created_by
      ) values (
        p_store_id, v_reversal.supplier_id, p_purchase_id, 'adjustment', -v_reversal.amt,
        'Purchase deleted — reversing payable amount', (select auth.uid())
      );
    end if;
  end loop;

  perform public.reverse_purchase_stock(p_purchase_id);
  delete from public.purchases where id = p_purchase_id and store_id = p_store_id;
end;
$function$;
