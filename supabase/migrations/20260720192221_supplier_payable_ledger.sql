-- Phase 1 of the stockist/distributor-side feature set: accounts payable to
-- suppliers, mirroring the existing customer Udhaar (accounts receivable)
-- system exactly — same guard-trigger + apply-trigger shape, same ledger
-- table shape, same RLS restriction (client-direct inserts limited to
-- type = 'payment'; every other type only ever comes from a SECURITY
-- DEFINER RPC).

-- 1. suppliers.payable_balance (derived, like customers.credit_balance)
alter table suppliers add column payable_balance numeric(12, 2) not null default 0;

create type supplier_payable_transaction_type as enum (
  'purchase_payable',
  'payment',
  'adjustment'
);

-- 2. supplier_payable_transactions ledger
create table supplier_payable_transactions (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  supplier_id bigint not null references suppliers (id) on delete cascade,
  purchase_id bigint references purchases (id) on delete set null,
  type supplier_payable_transaction_type not null,
  -- Positive = we owe more (a purchase on credit). Negative = we paid it down.
  amount numeric(12, 2) not null,
  note text,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index supplier_payable_transactions_store_id_idx
  on supplier_payable_transactions (store_id);
create index supplier_payable_transactions_supplier_id_idx
  on supplier_payable_transactions (supplier_id);
create index supplier_payable_transactions_purchase_id_idx
  on supplier_payable_transactions (purchase_id);

alter table supplier_payable_transactions enable row level security;

create policy supplier_payable_txn_platform_admin_all on supplier_payable_transactions
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy supplier_payable_txn_select_same_store on supplier_payable_transactions
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy supplier_payable_txn_insert_payment_same_store on supplier_payable_transactions
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and type = 'payment'
    and created_by = (select auth.uid())
  );

-- 3. Guard: payable_balance is derived data, same shape as
-- private.guard_customer_credit_balance().
create or replace function private.guard_supplier_payable_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payable_balance is distinct from old.payable_balance and pg_trigger_depth() <= 1 then
    raise exception 'payable_balance cannot be updated directly; insert a supplier_payable_transactions row instead';
  end if;
  return new;
end;
$$;

create trigger suppliers_guard_payable_balance
  before update on suppliers
  for each row
  execute function private.guard_supplier_payable_balance();

-- 4. Maintain payable_balance as a running total, same shape as
-- private.apply_credit_transaction().
create or replace function private.apply_supplier_payable_transaction()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.suppliers
  set payable_balance = payable_balance + new.amount
  where id = new.supplier_id;
  return new;
end;
$$;

create trigger supplier_payable_transactions_apply
  after insert on supplier_payable_transactions
  for each row
  execute function private.apply_supplier_payable_transaction();

-- 5. purchases.amount_paid, mirroring sales.amount_paid. Backfill existing
-- rows as fully paid (the only assumption possible — there's no historical
-- payment data to recover) so no pre-existing purchase silently becomes
-- "owed" the moment this ships.
alter table purchases add column amount_paid numeric(12, 2) not null default 0;
update purchases set amount_paid = total;

-- 6. create_purchase / update_purchase / delete_purchase: take amount_paid,
-- and post/reverse the corresponding supplier_payable_transactions entry.
-- Ledger entries are never deleted or rewritten in place — edits/deletes
-- post a reversing 'adjustment' entry against the OLD supplier/amount, then
-- (for edits) a fresh 'purchase_payable' entry against the new one. This
-- keeps the ledger a true append-only audit trail and avoids the exact bug
-- class found earlier in the customer ledger: deleting a row does NOT
-- reverse the derived balance, only an INSERT (via the apply trigger) does.

create or replace function public.create_purchase(
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date,
  p_items jsonb,
  p_amount_paid numeric default null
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
  v_line_total_inclusive numeric(12,2);
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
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

    v_line_total_inclusive := v_quantity * v_unit_cost * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  v_total := round(v_total, 2);
  -- Default to "paid in full" so existing (pre-Phase-1) workflows are
  -- unaffected unless the form is explicitly told otherwise.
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
  p_amount_paid numeric default null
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
  v_line_total_inclusive numeric(12,2);
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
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

  -- Reverse whatever this purchase previously contributed to the OLD
  -- supplier's payable balance, before anything else changes.
  select supplier_id into v_old_supplier_id
  from public.purchases
  where id = p_purchase_id and store_id = p_store_id;

  select coalesce(sum(amount), 0) into v_old_payable
  from public.supplier_payable_transactions
  where purchase_id = p_purchase_id and type = 'purchase_payable';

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

create or replace function public.delete_purchase(
  p_purchase_id bigint,
  p_store_id bigint
) returns void
language plpgsql
security definer
set search_path = ''
as $$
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

  for v_reversal in
    select supplier_id, sum(amount) as amt
    from public.supplier_payable_transactions
    where purchase_id = p_purchase_id and type = 'purchase_payable'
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
$$;
