-- Edit Bill: the rate of a line can be changed (2026-12-02, store owner request; same rule as the counter,
-- migration 20261202120000).
--
-- edit_sale kept each existing line's billed price and priced new lines from the medicine. It now accepts an
-- optional p_items[].unit_price for any line: > 0, and never above the MRP (an existing line: the MRP it was billed
-- with; a new line: the batch MRP, via the existing check). The edit history records the old and new rate, and a
-- rate-only edit counts as a change. Same signature (grants kept). Body = the LIVE definition (2026-12-02) with only
-- the marked parts added.

CREATE OR REPLACE FUNCTION public.edit_sale(p_store_id bigint, p_sale_id bigint, p_expected_updated_at timestamp with time zone, p_items jsonb, p_discount_amount numeric, p_amount_paid numeric, p_reason text, p_prescription_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_sale public.sales%rowtype;
  v_item jsonb;
  v_line record;
  v_sale_item_id bigint;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_quantity integer;
  v_free_quantity integer;
  v_discount_percent numeric(5,2);
  v_unit_price numeric(10,2);
  v_gst_percent numeric(5,2);
  v_mrp numeric(10,2);
  v_rx boolean;
  v_any_rx boolean := false;
  v_batch_qty integer;
  v_batch_expiry date;
  v_batch_mrp numeric(10,2);
  v_old_units integer;
  v_kept_ids bigint[] := '{}';
  v_line_total_inclusive numeric(12,2);
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_total numeric(12,2) := 0;
  v_discount_ratio numeric;
  v_credit_amount numeric(12,2);
  v_old_credit_sum numeric(12,2);
  v_delta numeric(12,2);
  v_customer_balance numeric(12,2);
  v_customer_credit_limit numeric(12,2);
  v_before jsonb;
  v_after_items jsonb;
  v_changes jsonb;
  v_revision integer;
  v_prescription_note text;
  v_reason text;
  v_rate_text text;
  v_rate numeric;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = v_uid and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to edit a sale for this store';
  end if;

  if v_caller_role is null or v_caller_role not in ('owner', 'pharmacist', 'platform_admin') then
    raise exception 'only an owner or pharmacist can edit a bill';
  end if;

  -- trim() only strips spaces; a tab/newline-only reason must count as blank.
  if p_reason is null or p_reason !~ '\S' then
    raise exception 'a reason is required to edit a bill';
  end if;
  v_reason := btrim(p_reason, E' \t\r\n');

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'sale must have at least one item';
  end if;

  if p_discount_amount is null or p_discount_amount < 0 then
    raise exception 'discount cannot be negative';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;

  -- Postgres sorts NaN above every number, so NaN passes every "> x" /
  -- "< 0" check above and would land in the Udhaar ledger. Reject NaN and
  -- Infinity explicitly (both fail "< 1e12").
  if not (p_discount_amount < 1e12) then
    raise exception 'discount must be a valid amount';
  end if;

  if not (p_amount_paid < 1e12) then
    raise exception 'amount paid must be a valid amount';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  if v_sale.status <> 'completed' then
    raise exception 'only a completed sale can be edited';
  end if;

  if p_expected_updated_at is null or v_sale.updated_at <> p_expected_updated_at then
    raise exception 'bill was changed by someone else — reload and try again';
  end if;

  if private.is_old_pricing_era(v_sale.sale_date) then
    raise exception 'bills dated before 16-Jul-2026 cannot be edited';
  end if;

  if (now() at time zone 'Asia/Kolkata')::date > private.sale_edit_deadline(v_sale.sale_date) then
    raise exception 'edit window for this bill closed on %', private.sale_edit_deadline(v_sale.sale_date);
  end if;

  -- Lock the lines before checking for returns: create_sale_return locks the
  -- sale_items row it returns against, so a concurrent return either already
  -- committed (seen below) or waits for this edit to finish.
  perform 1 from public.sale_items where sale_id = p_sale_id for update;

  if exists (select 1 from public.sale_returns where sale_id = p_sale_id) then
    raise exception 'sale has returns — use Return Items instead of editing';
  end if;

  select jsonb_build_object(
    'subtotal', v_sale.subtotal,
    'discount_amount', v_sale.discount_amount,
    'cgst_amount', v_sale.cgst_amount,
    'sgst_amount', v_sale.sgst_amount,
    'igst_amount', v_sale.igst_amount,
    'total', v_sale.total,
    'amount_paid', v_sale.amount_paid,
    'payment_mode', v_sale.payment_mode,
    'customer_id', v_sale.customer_id,
    'prescription_note', v_sale.prescription_note,
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'sale_item_id', si.id,
      'medicine_id', si.medicine_id,
      'medicine_name', m.name,
      'batch_id', si.batch_id,
      'batch_no', b.batch_no,
      'quantity', si.quantity,
      'free_quantity', si.free_quantity,
      'unit_price', si.unit_price,
      'discount_percent', si.discount_percent,
      'gst_percent', si.gst_percent,
      'mrp', si.mrp
    ) order by si.id), '[]'::jsonb)
  )
  into v_before
  from public.sale_items si
  join public.medicines m on m.id = si.medicine_id
  join public.medicine_batches b on b.id = si.batch_id
  where si.sale_id = p_sale_id;

  -- Lock every batch this edit can touch, in id order, before changing any.
  perform 1
  from public.medicine_batches
  where store_id = p_store_id
    and id in (
      select batch_id from public.sale_items where sale_id = p_sale_id
      union
      select (e ->> 'batch_id')::bigint from jsonb_array_elements(p_items) e
      where nullif(e ->> 'batch_id', '') is not null
    )
  order by id
  for update;

  -- 1) Put every original unit (paid + free) back on its own batch. Step 2
  --    then takes the edited quantities out again, so an unchanged line nets
  --    to zero and a reduced line leaves the difference in stock.
  for v_line in
    select batch_id, sum(quantity + free_quantity) as qty
    from public.sale_items
    where sale_id = p_sale_id
    group by batch_id
  loop
    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand + v_line.qty
    where id = v_line.batch_id;
  end loop;

  -- 2) Apply the edited bill.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_sale_item_id := nullif(v_item ->> 'sale_item_id', '')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'free_quantity')::integer, 0);
    v_discount_percent := coalesce((v_item ->> 'discount_percent')::numeric, 0);
    v_medicine_id := null;
    v_batch_id := null;
    v_unit_price := null;
    v_gst_percent := null;
    v_mrp := null;
    v_rx := false;

    if v_quantity <= 0 then
      raise exception 'quantity must be positive for every line — remove the line instead';
    end if;

    if v_free_quantity < 0 then
      raise exception 'free quantity cannot be negative';
    end if;

    if v_discount_percent < 0 or v_discount_percent > 100 then
      raise exception 'discount percent must be between 0 and 100';
    end if;

    if v_sale_item_id is not null then
      -- A line that was already on the bill: original price/GST/MRP/batch.
      if v_sale_item_id = any(v_kept_ids) then
        raise exception 'sale item % listed twice', v_sale_item_id;
      end if;

      select medicine_id, batch_id, unit_price, gst_percent, mrp, quantity + free_quantity
      into v_medicine_id, v_batch_id, v_unit_price, v_gst_percent, v_mrp, v_old_units
      from public.sale_items
      where id = v_sale_item_id and sale_id = p_sale_id;

      if not found then
        raise exception 'sale item % not found on this sale', v_sale_item_id;
      end if;

      select quantity_on_hand, expiry_date into v_batch_qty, v_batch_expiry
      from public.medicine_batches
      where id = v_batch_id;

      if v_quantity + v_free_quantity > v_old_units and v_batch_expiry < private.store_today() then
        raise exception 'batch % has expired (expiry %) and cannot be sold', v_batch_id, v_batch_expiry;
      end if;

      select prescription_required into v_rx from public.medicines where id = v_medicine_id;

      -- Rate changed while editing (this bill only; the medicine's own price is untouched). Optional: without it the
      -- line keeps its price. Positive, and never above the MRP this line was billed with.
      v_rate_text := nullif(btrim(v_item ->> 'unit_price'), '');
      if v_rate_text is not null then
        v_rate := v_rate_text::numeric;
        if not (v_rate > 0 and v_rate < 1e9) then
          raise exception 'rate must be a positive amount for medicine %', v_medicine_id;
        end if;
        v_unit_price := round(v_rate, 2);
        if v_mrp > 0 and v_unit_price > v_mrp then
          raise exception 'unit price (%) exceeds MRP (%) for medicine % batch %', v_unit_price, v_mrp, v_medicine_id, v_batch_id;
        end if;
      end if;

      update public.sale_items
      set quantity = v_quantity,
          free_quantity = v_free_quantity,
          discount_percent = v_discount_percent,
          unit_price = v_unit_price
      where id = v_sale_item_id;
    else
      -- A new line: priced and validated exactly like create_sale.
      v_medicine_id := (v_item ->> 'medicine_id')::bigint;
      v_batch_id := (v_item ->> 'batch_id')::bigint;

      select selling_price, gst_percent, prescription_required
      into v_unit_price, v_gst_percent, v_rx
      from public.medicines
      where id = v_medicine_id and store_id = p_store_id and is_active;

      if v_unit_price is null then
        raise exception 'medicine % not found for this store', v_medicine_id;
      end if;

      -- Rate changed while editing (this bill only; the medicine's own price is untouched). Optional: without it the
      -- line keeps its price. Positive, and never above the batch MRP (checked below, as for any price).
      v_rate_text := nullif(btrim(v_item ->> 'unit_price'), '');
      if v_rate_text is not null then
        v_rate := v_rate_text::numeric;
        if not (v_rate > 0 and v_rate < 1e9) then
          raise exception 'rate must be a positive amount for medicine %', v_medicine_id;
        end if;
        v_unit_price := round(v_rate, 2);
      end if;

      select quantity_on_hand, expiry_date, mrp into v_batch_qty, v_batch_expiry, v_batch_mrp
      from public.medicine_batches
      where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id;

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

      v_mrp := case when v_batch_mrp > 0 then v_batch_mrp else v_unit_price end;

      insert into public.sale_items (
        sale_id, medicine_id, batch_id, quantity, free_quantity, unit_price, mrp, discount_percent, gst_percent
      ) values (
        p_sale_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_price, v_mrp, v_discount_percent, v_gst_percent
      )
      returning id into v_sale_item_id;
    end if;

    v_kept_ids := v_kept_ids || v_sale_item_id;

    if coalesce(v_rx, false) then
      v_any_rx := true;
    end if;

    -- Re-read after step 1 and any earlier line on the same batch.
    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id;

    if v_batch_qty < v_quantity + v_free_quantity then
      raise exception 'insufficient stock in batch %: have %, need %',
        v_batch_id, v_batch_qty, v_quantity + v_free_quantity;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - (v_quantity + v_free_quantity)
    where id = v_batch_id;

    -- Same reverse-GST math as create_sale (unit_price is GST-inclusive).
    v_line_total_inclusive := v_quantity * v_unit_price * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  -- 3) Lines left out of the payload were removed (their stock went back in step 1).
  delete from public.sale_items
  where sale_id = p_sale_id and not (id = any(v_kept_ids));

  v_prescription_note := coalesce(nullif(trim(p_prescription_note), ''), v_sale.prescription_note);
  if v_any_rx and (v_prescription_note is null or trim(v_prescription_note) = '') then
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
  v_total := round(v_total, 2);

  select coalesce(jsonb_agg(jsonb_build_object(
    'sale_item_id', si.id,
    'medicine_id', si.medicine_id,
    'medicine_name', m.name,
    'batch_id', si.batch_id,
    'batch_no', b.batch_no,
    'quantity', si.quantity,
    'free_quantity', si.free_quantity,
    'unit_price', si.unit_price,
    'discount_percent', si.discount_percent,
    'gst_percent', si.gst_percent,
    'mrp', si.mrp
  ) order by si.id), '[]'::jsonb)
  into v_after_items
  from public.sale_items si
  join public.medicines m on m.id = si.medicine_id
  join public.medicine_batches b on b.id = si.batch_id
  where si.sale_id = p_sale_id;

  if v_after_items = v_before -> 'items'
     and p_discount_amount = v_sale.discount_amount
     and p_amount_paid = v_sale.amount_paid
     and v_prescription_note is not distinct from v_sale.prescription_note
  then
    raise exception 'nothing changed on this bill';
  end if;

  -- Payment rules (see header).
  v_credit_amount := v_total - p_amount_paid;

  if v_credit_amount > 0 and v_sale.customer_id is null then
    raise exception 'a customer must be selected to sell on credit';
  end if;

  if v_credit_amount < 0 then
    if v_sale.customer_id is null then
      raise exception 'amount paid cannot exceed the new bill total for a walk-in customer — refund the difference';
    end if;
    if p_amount_paid > v_sale.amount_paid then
      raise exception 'amount paid cannot be more than was already collected on this bill';
    end if;
  end if;

  update public.sales
  set subtotal = round(v_subtotal, 2),
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      -- Reset so the place-of-supply trigger re-derives IGST from the new
      -- CGST+SGST rather than adding the stale IGST on top.
      igst_amount = 0,
      total = v_total,
      amount_paid = p_amount_paid,
      prescription_note = v_prescription_note,
      edit_count = edit_count + 1,
      last_edited_at = now(),
      last_edited_by = v_uid
  where id = p_sale_id;

  -- Customer ledger: same convention as create_sale / update_sale_payment —
  -- this sale's own postings are its note-is-null rows (returns and
  -- cancellations carry a note), so post only the delta, note null, and the
  -- customer page folds it into the bill row.
  if v_sale.customer_id is not null then
    select coalesce(sum(amount), 0) into v_old_credit_sum
    from public.customer_credit_transactions
    where sale_id = p_sale_id and note is null;

    v_delta := v_credit_amount - v_old_credit_sum;

    if v_delta <> 0 then
      if v_delta > 0 then
        -- Only a bill that now owes MORE is checked against the limit; a
        -- reduction must never be blocked by an already-over-limit balance.
        select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
        from public.customers
        where id = v_sale.customer_id and store_id = p_store_id
        for update;

        if v_customer_credit_limit is not null and (v_customer_balance + v_delta) > v_customer_credit_limit then
          raise exception 'sale declined: would put customer balance at % against a credit limit of %',
            v_customer_balance + v_delta, v_customer_credit_limit;
        end if;
      end if;

      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, created_by
      ) values (
        p_store_id, v_sale.customer_id, p_sale_id, 'adjustment', v_delta, v_uid
      );
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'medicine_name', coalesce(a.e ->> 'medicine_name', b.e ->> 'medicine_name'),
    'batch_no', coalesce(a.e ->> 'batch_no', b.e ->> 'batch_no'),
    'old_qty', (b.e ->> 'quantity')::int,
    'new_qty', (a.e ->> 'quantity')::int,
    'old_free', (b.e ->> 'free_quantity')::int,
    'new_free', (a.e ->> 'free_quantity')::int,
    'old_disc', (b.e ->> 'discount_percent')::numeric,
    'new_disc', (a.e ->> 'discount_percent')::numeric,
    'unit_price', coalesce(a.e ->> 'unit_price', b.e ->> 'unit_price')::numeric,
    'old_price', (b.e ->> 'unit_price')::numeric,
    'new_price', (a.e ->> 'unit_price')::numeric
  ) order by coalesce(a.e ->> 'medicine_name', b.e ->> 'medicine_name')), '[]'::jsonb)
  into v_changes
  from jsonb_array_elements(v_before -> 'items') b(e)
  full join jsonb_array_elements(v_after_items) a(e)
    on (a.e ->> 'sale_item_id') = (b.e ->> 'sale_item_id')
  where a.e is null
     or b.e is null
     or (a.e ->> 'quantity') <> (b.e ->> 'quantity')
     or (a.e ->> 'free_quantity') <> (b.e ->> 'free_quantity')
     or (a.e ->> 'discount_percent')::numeric <> (b.e ->> 'discount_percent')::numeric
     or (a.e ->> 'unit_price')::numeric <> (b.e ->> 'unit_price')::numeric;

  v_revision := v_sale.edit_count + 1;

  insert into public.sale_revisions (
    store_id, sale_id, revision_no, edited_by, reason,
    before_total, after_total, before_amount_paid, after_amount_paid,
    changes, before_snapshot
  ) values (
    p_store_id, p_sale_id, v_revision, v_uid, v_reason,
    v_sale.total, v_total, v_sale.amount_paid, p_amount_paid,
    v_changes, v_before
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    v_uid, p_store_id, 'sale.edit', p_sale_id::text,
    jsonb_build_object(
      'sale_number', v_sale.sale_number,
      'reason', v_reason,
      'revision', v_revision,
      'before_total', v_sale.total,
      'after_total', v_total,
      'before_amount_paid', v_sale.amount_paid,
      'after_amount_paid', p_amount_paid
    )
  );

  return v_revision;
end;
$function$;

notify pgrst, 'reload schema';
