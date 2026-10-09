-- Hardening from the 2026-10-09 money/stock audit: 44 attack attempts as a
-- store owner/staff against the live DB (rolled back), 24 got through. Same
-- classes of hole as the Edit Payment bug:
--
-- 1. Direct table writes that skip the checked functions. The app never uses
--    them (all stock/purchase writes go through RPCs, which run as the table
--    owner with RLS not forced, so they are unaffected); now platform-admin only:
--      medicine_batches INSERT/UPDATE  (set stock to anything, invent a batch,
--                                       zero the cost to fake profit)
--      purchases INSERT/UPDATE         (rewrite totals; supplier ledger desyncs)
--      purchase_items INSERT
-- 2. Ledger rows the app does insert directly (Record payment) are only
--    accepted in the shape the app writes: a payment is negative, not tied to
--    a bill / purchase (those rows make up each bill's own Udhaar sum), never
--    a reversal. Supplier payments (cash out) need owner/pharmacist/accountant.
-- 3. NaN and absurd numbers. NaN sorts above every number in Postgres, so
--    "amount > 0" / ">= 0" let it through (a NaN supplier payment or a NaN
--    purchase unit cost turned the supplier balance into NaN).
--    "abs(x) < bound" fails for NaN and Infinity. Verified before writing: no
--    existing row violates these, except one medicine stored with GST 49% --
--    that constraint is NOT VALID (new and edited rows are checked).
-- 4. Who: credit limits only by owner/pharmacist; expenses added, edited or
--    deleted only by owner/accountant (matches canManageExpenses in the app).
-- 5. create_sale records at most the bill total as paid (cash tendered above
--    it is change). Body otherwise identical to the live definition.

-- ---------- 1. close unused direct-write paths ----------
drop policy if exists medicine_batches_insert on public.medicine_batches;
drop policy if exists medicine_batches_update on public.medicine_batches;
create policy medicine_batches_insert on public.medicine_batches
  for insert to authenticated with check ((select private.is_platform_admin()));
create policy medicine_batches_update on public.medicine_batches
  for update to authenticated
  using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));

drop policy if exists purchases_insert on public.purchases;
drop policy if exists purchases_update on public.purchases;
create policy purchases_insert on public.purchases
  for insert to authenticated with check ((select private.is_platform_admin()));
create policy purchases_update on public.purchases
  for update to authenticated
  using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));

drop policy if exists purchase_items_insert on public.purchase_items;
create policy purchase_items_insert on public.purchase_items
  for insert to authenticated with check ((select private.is_platform_admin()));

-- ---------- 2. ledger rows written directly by the app ----------
drop policy if exists credit_txn_insert on public.customer_credit_transactions;
create policy credit_txn_insert on public.customer_credit_transactions
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and type = 'payment'::public.credit_transaction_type
      and created_by = (select auth.uid())
      and amount < 0
      and sale_id is null
      and reversal_of is null
    )
  );

drop policy if exists supplier_payable_txn_insert_payment_same_store on public.supplier_payable_transactions;
create policy supplier_payable_txn_insert_payment_same_store on public.supplier_payable_transactions
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and type = 'payment'::public.supplier_payable_transaction_type
    and created_by = (select auth.uid())
    and amount < 0
    and purchase_id is null
    and reversal_of is null
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  );

-- ---------- 3. finite, sane numbers ----------
alter table public.supplier_payable_transactions
  add constraint supplier_payable_transactions_amount_finite check (abs(amount) < 1e12);

alter table public.expenses
  add constraint expenses_amount_finite check (amount < 1e12);

alter table public.medicines
  add constraint medicines_selling_price_finite check (selling_price < 1e9);
alter table public.medicines
  add constraint medicines_gst_percent_range check (gst_percent >= 0 and gst_percent <= 28) not valid;

alter table public.medicine_batches
  add constraint medicine_batches_money_finite check (
    purchase_price >= 0 and purchase_price < 1e9 and mrp >= 0 and mrp < 1e9
  );

alter table public.purchases
  add constraint purchases_money_finite check (
    subtotal >= 0 and subtotal < 1e12 and cgst_amount >= 0 and cgst_amount < 1e12
    and sgst_amount >= 0 and sgst_amount < 1e12 and total >= 0 and total < 1e12
    and amount_paid >= 0 and amount_paid < 1e12
  );

alter table public.purchase_items
  add constraint purchase_items_values_sane check (
    unit_cost >= 0 and unit_cost < 1e9 and mrp >= 0 and mrp < 1e9
    and free_quantity >= 0
    and discount_percent >= 0 and discount_percent <= 100
    and coalesce(scheme_percent, 0) >= 0 and coalesce(scheme_percent, 0) <= 100
    and gst_percent >= 0 and gst_percent <= 28
  );

alter table public.sale_items
  add constraint sale_items_values_sane check (
    unit_price >= 0 and unit_price < 1e9 and free_quantity >= 0
    and discount_percent >= 0 and discount_percent <= 100
  );

alter table public.customers
  add constraint customers_credit_limit_sane check (
    credit_limit is null or (credit_limit >= 0 and credit_limit < 1e12)
  );

-- ---------- 4. who ----------
create or replace function private.guard_customer_credit_limit()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- Direct client writes only (RPCs run as their owner; service_role is server-side).
  if current_user in ('authenticated', 'anon')
     and (
       (tg_op = 'INSERT' and new.credit_limit is not null)
       or (tg_op = 'UPDATE' and new.credit_limit is distinct from old.credit_limit)
     )
     and not coalesce((select private.is_platform_admin()), false)
     and not coalesce(
       (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role),
       false
     )
  then
    raise exception 'only an owner or pharmacist can set a credit limit'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists customers_guard_credit_limit on public.customers;
create trigger customers_guard_credit_limit
  before insert or update on public.customers
  for each row execute function private.guard_customer_credit_limit();

drop policy if exists expenses_store_all on public.expenses;
create policy expenses_store_select on public.expenses
  for select to authenticated
  using (store_id = (select private.current_store_id()));
create policy expenses_store_insert on public.expenses
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
    and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
  );
create policy expenses_store_update on public.expenses
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
  );
create policy expenses_store_delete on public.expenses
  for delete to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
  );

-- ---------- 5. create_sale: paid never above the bill ----------
CREATE OR REPLACE FUNCTION public.create_sale(p_store_id bigint, p_items jsonb, p_customer_id bigint DEFAULT NULL::bigint, p_discount_amount numeric DEFAULT 0, p_payment_mode payment_mode DEFAULT 'cash'::payment_mode, p_amount_paid numeric DEFAULT 0, p_prescription_note text DEFAULT NULL::text, p_prescription_image_path text DEFAULT NULL::text, p_doctor_name text DEFAULT NULL::text, p_doctor_reg_no text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_sale_id bigint;
  v_sale_number text;
  v_subtotal numeric(12, 2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_total numeric(12, 2) := 0;
  v_credit_amount numeric(12, 2);
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_quantity integer;
  v_free_quantity integer;
  v_mrp numeric(10,2);
  v_discount_percent numeric(5,2);
  v_unit_price numeric(10, 2);
  v_gst_percent numeric(5, 2);
  v_prescription_required boolean;
  v_any_rx_required boolean := false;
  v_batch_qty integer;
  v_batch_expiry date;
  v_batch_mrp numeric(10, 2);

  v_line_total_inclusive numeric(12, 2);
  v_line_taxable_value numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_total_qty_to_deduct integer;
  v_discount_ratio numeric;
  v_customer_balance numeric(12, 2);
  v_customer_credit_limit numeric(12, 2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to bill for this store';
  end if;

  if p_customer_id is not null
     and not exists (select 1 from public.customers where id = p_customer_id and store_id = p_store_id)
  then
    raise exception 'customer % not found for this store', p_customer_id;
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
    prescription_note, prescription_image_path, status, doctor_name, doctor_reg_no
  ) values (
    p_store_id, v_sale_number, p_customer_id, (select auth.uid()), p_payment_mode,
    p_prescription_note, p_prescription_image_path, 'completed', p_doctor_name, p_doctor_reg_no
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicine_id')::bigint;
    v_batch_id := (v_item ->> 'batch_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'free_quantity')::integer, 0);
    v_discount_percent := coalesce((v_item ->> 'discount_percent')::numeric, 0);

    if v_quantity <= 0 then
      raise exception 'quantity must be positive for medicine %', v_medicine_id;
    end if;

    if v_discount_percent < 0 or v_discount_percent > 100 then
      raise exception 'discount percent must be between 0 and 100 for medicine %', v_medicine_id;
    end if;

    v_total_qty_to_deduct := v_quantity + v_free_quantity;

    select selling_price, gst_percent, prescription_required
    into v_unit_price, v_gst_percent, v_prescription_required
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id and is_active;

    if v_unit_price is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    if v_prescription_required then
      v_any_rx_required := true;
    end if;

    select quantity_on_hand, expiry_date, mrp into v_batch_qty, v_batch_expiry, v_batch_mrp
    from public.medicine_batches
    where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id
    for update;

    if v_batch_qty is null then
      raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
    end if;

    if v_batch_expiry < current_date then
      raise exception 'batch % has expired (expiry %) and cannot be sold', v_batch_id, v_batch_expiry;
    end if;

    if v_batch_mrp > 0 and v_unit_price > v_batch_mrp then
      raise exception 'unit price (%) exceeds MRP (%) for medicine % batch %',
        v_unit_price, v_batch_mrp, v_medicine_id, v_batch_id;
    end if;

    -- Fall back to the catalog price when the batch's own mrp was never set
    -- (a real state — see opening-stock-import gotcha in brain.md) rather
    -- than storing a bare 0, mirroring the client's prior fallback.
    v_mrp := case when v_batch_mrp > 0 then v_batch_mrp else v_unit_price end;

    if v_batch_qty < v_total_qty_to_deduct then
      raise exception 'insufficient stock in batch %: have %, need %',
        v_batch_id, v_batch_qty, v_total_qty_to_deduct;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - v_total_qty_to_deduct
    where id = v_batch_id;

    insert into public.sale_items (
      sale_id, medicine_id, batch_id, quantity, free_quantity, unit_price, mrp, discount_percent, gst_percent
    ) values (
      v_sale_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_price, v_mrp, v_discount_percent, v_gst_percent
    );

    -- Reverse GST Calculation (Assuming unit_price is inclusive of GST)
    v_line_total_inclusive := v_quantity * v_unit_price * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    -- Subtotal in sales table will track the Taxable Value
    v_subtotal := v_subtotal + v_line_taxable_value;
    -- Accumulated unrounded — rounded exactly once, after discount proration below.
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);

    -- Total will track the Inclusive Value
    v_total := v_total + v_line_total_inclusive;
  end loop;

  if v_any_rx_required and (p_prescription_note is null or trim(p_prescription_note) = '') then
    raise exception 'a prescription note is required — this sale includes one or more prescription-only medicines';
  end if;

  -- v_total here is the pre-discount inclusive total (line-level discounts
  -- are already folded in above; this is only the invoice-level discount).
  if p_discount_amount > v_total then
    raise exception 'discount cannot exceed the sale subtotal and tax';
  end if;

  -- A flat invoice-level discount reduces every line proportionally, so the
  -- tax reported must shrink with it too, not just the total.
  if p_discount_amount > 0 and v_total > 0 then
    v_discount_ratio := p_discount_amount / v_total;
    v_cgst := v_cgst * (1 - v_discount_ratio);
    v_sgst := v_sgst * (1 - v_discount_ratio);
  end if;

  v_total := v_total - p_discount_amount;
  v_cgst := round(v_cgst, 2);
  v_sgst := round(v_sgst, 2);
  v_subtotal := v_total - v_cgst - v_sgst;

  -- Cash tendered above the bill is change handed back, not payment: record
  -- at most the bill total (billing-client.tsx caps it too; this covers
  -- direct API calls). Found 2026-10-09: paid 1987.20 on a 1589.76 bill.
  if p_amount_paid > round(v_total, 2) then
    p_amount_paid := round(v_total, 2);
  end if;

  v_credit_amount := round(v_total, 2) - p_amount_paid;
  if v_credit_amount > 0 then
    if p_customer_id is null then
      raise exception 'a customer must be selected to sell on credit';
    end if;

    -- NEW: for update — see migration header. Without this lock, two
    -- concurrent credit sales for the same customer both read the same
    -- starting balance and can both pass the check below.
    select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
    from public.customers
    where id = p_customer_id and store_id = p_store_id
    for update;

    if v_customer_credit_limit is not null and (v_customer_balance + v_credit_amount) > v_customer_credit_limit then
      raise exception 'sale declined: would put customer balance at % against a credit limit of %',
        v_customer_balance + v_credit_amount, v_customer_credit_limit;
    end if;
  end if;

  update public.sales
  set subtotal = round(v_subtotal, 2),
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = round(v_total, 2),
      amount_paid = p_amount_paid
  where id = v_sale_id;

  if v_credit_amount > 0 then
    insert into public.customer_credit_transactions (
      store_id, customer_id, sale_id, type, amount, created_by
    ) values (
      p_store_id, p_customer_id, v_sale_id, 'sale_credit', v_credit_amount, (select auth.uid())
    );
  end if;

  return v_sale_id;
end;
$function$;
