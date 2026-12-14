-- Desktop offline billing support: devices, offline sales source, stock shortfall tracking,
-- and idempotent create_offline_sale RPC.
-- Written in Phase 4; NOT applied to production yet.
--
-- The customer already has an offline bill, so this RPC refuses only bad or not-allowed data
-- (price above MRP, staff below cost, unknown medicine/batch/customer, duplicate number, missing
-- prescription note). Late bills (after a long closure), a computer clock running ahead,
-- stock sold meanwhile by another counter and credit over the limit are SAVED and flagged.

CREATE TABLE IF NOT EXISTS public.desktop_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id bigint NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE DEFAULT private.current_store_id(),
  device_no integer NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, device_no)
);

ALTER TABLE public.desktop_devices ENABLE ROW LEVEL SECURITY;

CREATE POLICY desktop_devices_store_select ON public.desktop_devices
  FOR SELECT TO authenticated
  USING (store_id = private.current_store_id());

CREATE POLICY desktop_devices_store_insert ON public.desktop_devices
  FOR INSERT TO authenticated
  WITH CHECK (store_id = private.current_store_id());

CREATE POLICY desktop_devices_store_update ON public.desktop_devices
  FOR UPDATE TO authenticated
  USING (store_id = private.current_store_id())
  WITH CHECK (store_id = private.current_store_id());

CREATE TRIGGER enforce_store_good_standing_desktop_devices
  BEFORE INSERT OR UPDATE OR DELETE ON public.desktop_devices
  FOR EACH ROW EXECUTE FUNCTION private.enforce_store_good_standing();

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS desktop_device_id uuid REFERENCES public.desktop_devices(id);

-- (store_id, sale_number) is already unique: sales_store_sale_number_key (init schema).

CREATE TABLE IF NOT EXISTS public.sale_stock_issues (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store_id bigint NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE DEFAULT private.current_store_id(),
  sale_id bigint NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  medicine_id bigint NOT NULL REFERENCES public.medicines(id),
  batch_id bigint NOT NULL REFERENCES public.medicine_batches(id),
  short_qty integer NOT NULL CHECK (short_qty > 0),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sale_stock_issues_unresolved_idx
  ON public.sale_stock_issues (store_id, created_at DESC)
  WHERE resolved_at IS NULL;

ALTER TABLE public.sale_stock_issues ENABLE ROW LEVEL SECURITY;

CREATE POLICY sale_stock_issues_store_select ON public.sale_stock_issues
  FOR SELECT TO authenticated
  USING (store_id = private.current_store_id());

CREATE POLICY sale_stock_issues_store_update ON public.sale_stock_issues
  FOR UPDATE TO authenticated
  USING (store_id = private.current_store_id())
  WITH CHECK (store_id = private.current_store_id());

CREATE TRIGGER enforce_store_good_standing_sale_stock_issues
  BEFORE INSERT OR UPDATE OR DELETE ON public.sale_stock_issues
  FOR EACH ROW EXECUTE FUNCTION private.enforce_store_good_standing();

CREATE OR REPLACE FUNCTION public.create_offline_sale(
  p_store_id bigint,
  p_client_request_id uuid,
  p_sold_at timestamptz,
  p_device_id uuid,
  p_invoice_no text,
  p_items jsonb,
  p_customer_id bigint DEFAULT NULL::bigint,
  p_discount_amount numeric DEFAULT 0,
  p_payment_mode payment_mode DEFAULT 'cash'::payment_mode,
  p_amount_paid numeric DEFAULT 0,
  p_prescription_note text DEFAULT NULL::text,
  p_doctor_name text DEFAULT NULL::text,
  p_doctor_reg_no text DEFAULT NULL::text,
  p_cash_portion numeric DEFAULT NULL::numeric,
  p_round_cash boolean DEFAULT false,
  p_billed_by uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_existing_sale_id bigint;
  v_existing_invoice_no text;
  v_device_last_seen timestamptz;
  v_sale_id bigint;
  v_sale_ist_date date;
  v_subtotal numeric(12, 2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_total numeric(12, 2) := 0;
  v_round_off numeric(5, 2) := 0;
  v_payable numeric(12, 2);
  v_credit_amount numeric(12, 2);
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_quantity integer;
  v_free_quantity integer;
  v_discount_percent numeric(5, 2);
  v_rate_text text;
  v_rate numeric;
  v_unit_price numeric(10, 2);
  v_gst_percent numeric(5, 2);
  v_prescription_required boolean;
  v_any_rx_required boolean := false;
  v_batch_qty integer;
  v_batch_mrp numeric(10, 2);
  v_batch_cost numeric(10, 2);
  v_cost_incl_gst boolean;
  v_mrp numeric(10, 2);
  v_line_total_inclusive numeric(12, 2);
  v_line_taxable_value numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_total_qty_to_deduct integer;
  v_remaining_to_deduct integer;
  v_take_qty integer;
  v_alt_batch record;
  v_stock_issues jsonb := '[]'::jsonb;
  v_discount_ratio numeric;
  v_customer_balance numeric(12, 2);
  v_customer_credit_limit numeric(12, 2);
  v_over_credit_limit boolean := false;
  v_clock_ahead boolean := false;
  v_billed_by uuid;
  v_orig_take integer;
  v_alt_portions jsonb;
  v_portions jsonb;
  v_k integer;
  v_paid_rows integer;
  v_paid_left integer;
  v_i integer;
  v_p jsonb;
  v_p_qty integer;
  v_p_paid integer;
  v_p_add integer;
  v_last_item_id bigint;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to bill for this store';
  end if;

  if v_caller_role not in ('owner', 'pharmacist', 'staff', 'platform_admin') then
    raise exception 'role not permitted to bill';
  end if;

  if not private.store_in_good_standing(p_store_id) then
    raise exception 'store subscription is not active';
  end if;

  if p_client_request_id is null then
    raise exception 'client request id is required';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('offline_sale:' || p_store_id::text || ':' || p_client_request_id::text, 0)
  );

  select id, sale_number into v_existing_sale_id, v_existing_invoice_no
  from public.sales
  where store_id = p_store_id and client_request_id = p_client_request_id;

  if v_existing_sale_id is not null then
    return jsonb_build_object(
      'saleId', v_existing_sale_id,
      'invoiceNo', v_existing_invoice_no,
      'stockIssues', coalesce(
        (select jsonb_agg(jsonb_build_object(
          'medicineId', ssi.medicine_id,
          'batchId', ssi.batch_id,
          'shortQty', ssi.short_qty
        )) from public.sale_stock_issues ssi where ssi.sale_id = v_existing_sale_id),
        '[]'::jsonb
      )
    );
  end if;

  select last_seen_at into v_device_last_seen
  from public.desktop_devices
  where id = p_device_id and store_id = p_store_id;

  if v_device_last_seen is null then
    raise exception 'desktop device % not registered for this store', p_device_id;
  end if;

  if p_sold_at is null then
    raise exception 'sale time is required';
  end if;

  -- A shop computer's clock running ahead must not lose the bill: record it as sold now.
  -- No "too old" limit here: the computer itself stops billing after 72 h offline, and a bill
  -- made then may reach us days later (shop closed, internet down), which is still a real sale.
  if p_sold_at > now() + interval '5 minutes' then
    v_clock_ahead := true;
    p_sold_at := now();
  end if;

  -- The cashier who made the bill (from the computer), when still a member of this store.
  v_billed_by := (select auth.uid());
  if p_billed_by is not null and exists (
    select 1 from public.profiles where id = p_billed_by and store_id = p_store_id
  ) then
    v_billed_by := p_billed_by;
  end if;

  if p_invoice_no is null or btrim(p_invoice_no) = '' then
    raise exception 'invoice number is required';
  end if;

  if exists (select 1 from public.sales where store_id = p_store_id and sale_number = p_invoice_no) then
    raise exception 'duplicate invoice number % for this store', p_invoice_no;
  end if;

  if p_customer_id is not null
     and not exists (select 1 from public.customers where id = p_customer_id and store_id = p_store_id)
  then
    raise exception 'customer % not found for this store', p_customer_id;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'sale must have at least one item';
  end if;

  if p_discount_amount < 0 or p_amount_paid < 0 then
    raise exception 'amounts cannot be negative';
  end if;

  if p_cash_portion is not null then
    if p_payment_mode <> 'upi' then
      raise exception 'a cash portion can only be recorded on a UPI payment';
    end if;
    if not (p_cash_portion > 0 and p_cash_portion < 1e12) then
      raise exception 'cash portion must be a valid amount';
    end if;
  end if;

  v_sale_ist_date := (p_sold_at at time zone 'Asia/Kolkata')::date;

  insert into public.sales (
    store_id, sale_number, sale_date, customer_id, user_id, payment_mode,
    prescription_note, status, doctor_name, doctor_reg_no, client_request_id,
    source, desktop_device_id, created_at
  ) values (
    p_store_id, p_invoice_no, p_sold_at, p_customer_id, v_billed_by, p_payment_mode,
    p_prescription_note, 'completed', p_doctor_name, p_doctor_reg_no, p_client_request_id,
    'desktop_offline', p_device_id, p_sold_at
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicine_id')::bigint;
    v_batch_id := (v_item ->> 'batch_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'free_quantity')::integer, 0);
    v_discount_percent := coalesce((v_item ->> 'discount_percent')::numeric, 0);

    if v_quantity <= 0 or v_free_quantity < 0 then
      raise exception 'invalid quantity for medicine %', v_medicine_id;
    end if;

    if v_discount_percent < 0 or v_discount_percent > 100 then
      raise exception 'discount percent must be between 0 and 100 for medicine %', v_medicine_id;
    end if;

    v_total_qty_to_deduct := v_quantity + v_free_quantity;

    select selling_price, gst_percent, prescription_required
    into v_unit_price, v_gst_percent, v_prescription_required
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id;

    if v_unit_price is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    v_rate_text := nullif(btrim(v_item ->> 'unit_price'), '');
    if v_rate_text is not null then
      v_rate := v_rate_text::numeric;
      if not (v_rate > 0 and v_rate < 1e9) then
        raise exception 'rate must be positive for medicine %', v_medicine_id;
      end if;
      v_unit_price := round(v_rate, 2);
    end if;

    if v_prescription_required then
      v_any_rx_required := true;
    end if;

    select quantity_on_hand, mrp, purchase_price
    into v_batch_qty, v_batch_mrp, v_batch_cost
    from public.medicine_batches
    where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id
    for update;

    if v_batch_qty is null then
      raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
    end if;

    if v_batch_mrp > 0 and v_unit_price > v_batch_mrp then
      raise exception 'unit price (%) exceeds MRP (%) for medicine % batch %',
        v_unit_price, v_batch_mrp, v_medicine_id, v_batch_id;
    end if;

    v_cost_incl_gst := null;
    if coalesce(v_caller_role::text, '') not in ('owner', 'pharmacist', 'platform_admin')
       and v_batch_cost is not null and v_batch_cost > 0 then
      select p.is_gst_inclusive into v_cost_incl_gst
      from public.purchase_items pi
      join public.purchases p on p.id = pi.purchase_id
      where pi.batch_id = v_batch_id and p.store_id = p_store_id
      order by pi.id desc
      limit 1;
    end if;

    if coalesce(v_caller_role::text, '') not in ('owner', 'pharmacist', 'platform_admin')
       and v_batch_cost is not null and v_batch_cost > 0
       and (
         (v_unit_price * (1 - (v_discount_percent / 100)))
         / (case when coalesce(v_cost_incl_gst, true) then 1 else (1 + (v_gst_percent / 100)) end)
       ) < (v_batch_cost - 0.005)
    then
      raise exception 'below cost sale requires owner or pharmacist approval for medicine %', v_medicine_id;
    end if;

    v_mrp := case when v_batch_mrp > 0 then v_batch_mrp else v_unit_price end;

    -- Take stock from the billed batch, then the next FEFO batches (another counter may have sold
    -- it meanwhile). Each batch that gave stock gets its own sale line, so a later return puts the
    -- stock back where it came from. Whatever no batch had is recorded as a stock issue for the
    -- owner and stays on the billed batch's line.
    v_remaining_to_deduct := v_total_qty_to_deduct;
    v_orig_take := least(greatest(v_batch_qty, 0), v_remaining_to_deduct);
    if v_orig_take > 0 then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand - v_orig_take
      where id = v_batch_id;
      v_remaining_to_deduct := v_remaining_to_deduct - v_orig_take;
    end if;

    v_alt_portions := '[]'::jsonb;
    if v_remaining_to_deduct > 0 then
      for v_alt_batch in
        select id, quantity_on_hand, mrp
        from public.medicine_batches
        where store_id = p_store_id
          and medicine_id = v_medicine_id
          and id <> v_batch_id
          and quantity_on_hand > 0
          and expiry_date >= v_sale_ist_date
        order by expiry_date asc, id asc
        for update
      loop
        exit when v_remaining_to_deduct <= 0;
        v_take_qty := least(v_alt_batch.quantity_on_hand, v_remaining_to_deduct);
        update public.medicine_batches
        set quantity_on_hand = quantity_on_hand - v_take_qty
        where id = v_alt_batch.id;
        v_remaining_to_deduct := v_remaining_to_deduct - v_take_qty;
        v_alt_portions := v_alt_portions || jsonb_build_array(jsonb_build_object(
          'batch_id', v_alt_batch.id,
          'qty', v_take_qty,
          'mrp', case when coalesce(v_alt_batch.mrp, 0) > 0 then v_alt_batch.mrp else v_unit_price end
        ));
      end loop;
    end if;

    if v_remaining_to_deduct > 0 then
      insert into public.sale_stock_issues (store_id, sale_id, medicine_id, batch_id, short_qty)
      values (p_store_id, v_sale_id, v_medicine_id, v_batch_id, v_remaining_to_deduct);

      v_stock_issues := v_stock_issues || jsonb_build_array(
        jsonb_build_object(
          'medicineId', v_medicine_id,
          'batchId', v_batch_id,
          'shortQty', v_remaining_to_deduct
        )
      );
    end if;

    -- Billed batch first (what it had + any shortfall), then the FEFO batches.
    v_portions := '[]'::jsonb;
    if v_orig_take + v_remaining_to_deduct > 0 then
      v_portions := jsonb_build_array(jsonb_build_object(
        'batch_id', v_batch_id, 'qty', v_orig_take + v_remaining_to_deduct, 'mrp', v_mrp
      ));
    end if;
    v_portions := v_portions || v_alt_portions;

    -- Split paid and free units over the lines: every line needs >= 1 paid unit
    -- (sale_items_quantity_positive). Rare case of more batches than paid units
    -- (e.g. 1 + 5 free over 3 batches): the extra free units ride on the last paid line.
    v_k := jsonb_array_length(v_portions);
    v_paid_rows := least(v_k, v_quantity);
    v_paid_left := v_quantity - v_paid_rows;
    v_last_item_id := null;
    for v_i in 0 .. v_k - 1 loop
      v_p := v_portions -> v_i;
      v_p_qty := (v_p ->> 'qty')::integer;
      if v_i < v_paid_rows then
        v_p_add := least(v_p_qty - 1, v_paid_left);
        v_p_paid := 1 + v_p_add;
        v_paid_left := v_paid_left - v_p_add;
        insert into public.sale_items (
          sale_id, medicine_id, batch_id, quantity, free_quantity, unit_price, mrp, discount_percent, gst_percent
        ) values (
          v_sale_id, v_medicine_id, (v_p ->> 'batch_id')::bigint, v_p_paid, v_p_qty - v_p_paid,
          v_unit_price, (v_p ->> 'mrp')::numeric, v_discount_percent, v_gst_percent
        )
        returning id into v_last_item_id;
      else
        update public.sale_items
        set free_quantity = free_quantity + v_p_qty
        where id = v_last_item_id;
      end if;
    end loop;

    v_line_total_inclusive := v_quantity * v_unit_price * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  if v_any_rx_required and (p_prescription_note is null or btrim(p_prescription_note) = '') then
    raise exception 'a prescription note is required for prescription-only medicines';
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

  if p_round_cash and p_payment_mode = 'cash' then
    v_round_off := round(v_total, 0) - v_total;
  end if;
  v_payable := v_total + v_round_off;

  if p_amount_paid > v_payable then
    p_amount_paid := v_payable;
  end if;

  if p_cash_portion is not null and not (p_cash_portion < p_amount_paid) then
    raise exception 'cash portion must be less than the amount paid';
  end if;

  v_credit_amount := v_payable - p_amount_paid;
  if v_credit_amount > 0 then
    if p_customer_id is null then
      raise exception 'a customer must be selected for credit sales';
    end if;

    select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
    from public.customers
    where id = p_customer_id and store_id = p_store_id
    for update;

    -- The counter already checked the limit with its copy of the balance; if the balance grew
    -- meanwhile the sale is still saved (the customer has the goods) and flagged in the audit log.
    if v_customer_credit_limit is not null and (v_customer_balance + v_credit_amount) > v_customer_credit_limit then
      v_over_credit_limit := true;
    end if;
  end if;

  update public.sales
  set subtotal = round(v_subtotal, 2),
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      round_off = v_round_off,
      total = v_payable,
      amount_paid = p_amount_paid,
      cash_portion = p_cash_portion
  where id = v_sale_id;

  if v_credit_amount > 0 then
    insert into public.customer_credit_transactions (
      store_id, customer_id, sale_id, type, amount, created_by
    ) values (
      p_store_id, p_customer_id, v_sale_id, 'sale_credit', v_credit_amount, (select auth.uid())
    );
  end if;

  insert into public.audit_logs (
    actor_id, store_id, action, target_id, details
  ) values (
    (select auth.uid()), p_store_id, 'sale.created', v_sale_id::text,
    jsonb_build_object(
      'sale_number', p_invoice_no,
      'total', v_payable,
      'source', 'desktop_offline',
      'device_id', p_device_id,
      'sent_by', (select auth.uid()),
      'clock_ahead', v_clock_ahead,
      'over_credit_limit', v_over_credit_limit
    )
  );

  return jsonb_build_object(
    'saleId', v_sale_id,
    'invoiceNo', p_invoice_no,
    'stockIssues', v_stock_issues,
    'overCreditLimit', v_over_credit_limit
  );
end;
$function$;

REVOKE ALL ON FUNCTION public.create_offline_sale(
  bigint, uuid, timestamptz, uuid, text, jsonb, bigint, numeric, payment_mode, numeric, text, text, text, numeric, boolean, uuid
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_offline_sale(
  bigint, uuid, timestamptz, uuid, text, jsonb, bigint, numeric, payment_mode, numeric, text, text, text, numeric, boolean, uuid
) TO authenticated;

-- Batches whose latest purchase bill had rates WITHOUT GST (their purchase_price is GST-exclusive).
-- The desktop counter needs this to run the same staff below-cost check as create_sale offline.
-- SECURITY INVOKER: RLS limits it to the caller's own store.
CREATE OR REPLACE FUNCTION public.desktop_gst_exclusive_cost_batches()
RETURNS TABLE (batch_id bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  select latest.batch_id
  from (
    select distinct on (pi.batch_id) pi.batch_id, p.is_gst_inclusive
    from public.purchase_items pi
    join public.purchases p on p.id = pi.purchase_id
    where pi.batch_id is not null
      and p.store_id = private.current_store_id()
    order by pi.batch_id, pi.id desc
  ) latest
  where latest.is_gst_inclusive = false;
$function$;

REVOKE ALL ON FUNCTION public.desktop_gst_exclusive_cost_batches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.desktop_gst_exclusive_cost_batches() TO authenticated;
