-- Generic updated_at maintenance, two integrity guard triggers, and the
-- create_sale RPC that atomically books a sale, deducts batch stock, and
-- (when underpaid) records the customer credit ledger entry.

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger stores_set_updated_at before update on stores
  for each row execute function private.set_updated_at();
create trigger profiles_set_updated_at before update on profiles
  for each row execute function private.set_updated_at();
create trigger suppliers_set_updated_at before update on suppliers
  for each row execute function private.set_updated_at();
create trigger customers_set_updated_at before update on customers
  for each row execute function private.set_updated_at();
create trigger medicines_set_updated_at before update on medicines
  for each row execute function private.set_updated_at();
create trigger medicine_batches_set_updated_at before update on medicine_batches
  for each row execute function private.set_updated_at();
create trigger purchases_set_updated_at before update on purchases
  for each row execute function private.set_updated_at();
create trigger sales_set_updated_at before update on sales
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Guard: prevent self privilege-escalation on profiles.
-- A user may always update their own display fields (full_name, phone), and
-- an owner may update their own store's staff — but role/store_id/is_active
-- may only change when the caller is a platform admin or the owner of the
-- row's (pre-change) store. Without this, the permissive
-- profiles_update_own_or_owner_managed RLS policy would let a user simply
-- rewrite their own role to 'platform_admin'.
-- ---------------------------------------------------------------------------

create or replace function private.enforce_profile_update_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     or new.store_id is distinct from old.store_id
     or new.is_active is distinct from old.is_active
  then
    if not (
      (select private.is_platform_admin())
      or (
        old.store_id = (select private.current_store_id())
        and (select private.current_role()) = 'owner'
      )
    ) then
      raise exception 'insufficient privileges to change role, store_id, or is_active';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_enforce_update_rules
  before update on profiles
  for each row
  execute function private.enforce_profile_update_rules();

-- ---------------------------------------------------------------------------
-- Guard: customers.credit_balance is derived data. It may only change via
-- private.apply_credit_transaction below (which reaches this trigger through
-- a nested call, i.e. pg_trigger_depth() > 1); a direct top-level client
-- UPDATE reaches it at depth 1 and is rejected.
-- ---------------------------------------------------------------------------

create or replace function private.guard_customer_credit_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.credit_balance is distinct from old.credit_balance and pg_trigger_depth() <= 1 then
    raise exception 'credit_balance cannot be updated directly; insert a customer_credit_transactions row instead';
  end if;
  return new;
end;
$$;

create trigger customers_guard_credit_balance
  before update on customers
  for each row
  execute function private.guard_customer_credit_balance();

-- ---------------------------------------------------------------------------
-- Maintain customers.credit_balance as a running total of
-- customer_credit_transactions (positive = owed, negative = paid down).
-- ---------------------------------------------------------------------------

create or replace function private.apply_credit_transaction()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.customers
  set credit_balance = credit_balance + new.amount
  where id = new.customer_id;
  return new;
end;
$$;

create trigger customer_credit_transactions_apply
  after insert on customer_credit_transactions
  for each row
  execute function private.apply_credit_transaction();

-- ---------------------------------------------------------------------------
-- create_sale: the only path that creates a sale. Runs SECURITY DEFINER so
-- billing staff (who intentionally do NOT hold direct inventory-edit rights,
-- see private.can_edit_inventory) can still deduct stock as a side effect of
-- a legitimate sale. Authorization is enforced explicitly inside the
-- function body instead of relying on table RLS. Prices/GST are looked up
-- from public.medicines server-side — never trusted from the caller — so a
-- tampered client payload cannot under- or over-charge.
--
-- p_items shape: [{"medicine_id": 1, "batch_id": 1, "quantity": 2}, ...]
--
-- Sale numbering uses a simple per-store per-day count; under concurrent
-- inserts this can collide, in which case the unique index on
-- (store_id, sale_number) rejects the insert and the client should retry.
-- Acceptable at pilot scale; revisit with a per-store sequence if needed.
-- ---------------------------------------------------------------------------

create or replace function public.create_sale(
  p_store_id bigint,
  p_items jsonb,
  p_customer_id bigint default null,
  p_discount_amount numeric default 0,
  p_payment_mode public.payment_mode default 'cash',
  p_amount_paid numeric default 0,
  p_prescription_note text default null,
  p_prescription_image_path text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_sale_id bigint;
  v_sale_number text;
  v_subtotal numeric(12, 2) := 0;
  v_cgst numeric(12, 2) := 0;
  v_sgst numeric(12, 2) := 0;
  v_total numeric(12, 2) := 0;
  v_credit_amount numeric(12, 2);
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_quantity integer;
  v_unit_price numeric(10, 2);
  v_gst_percent numeric(5, 2);
  v_batch_qty integer;
  v_line_total numeric(12, 2);
  v_line_gst numeric(12, 2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to bill for this store';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'sale must have at least one item';
  end if;

  select 'INV-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_sale_number
  from public.sales
  where store_id = p_store_id and sale_date::date = current_date;

  insert into public.sales (
    store_id, sale_number, customer_id, user_id, payment_mode,
    prescription_note, prescription_image_path, status
  ) values (
    p_store_id, v_sale_number, p_customer_id, (select auth.uid()), p_payment_mode,
    p_prescription_note, p_prescription_image_path, 'completed'
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicine_id')::bigint;
    v_batch_id := (v_item ->> 'batch_id')::bigint;
    v_quantity := (v_item ->> 'quantity')::integer;

    if v_quantity is null or v_quantity <= 0 then
      raise exception 'quantity must be positive for medicine %', v_medicine_id;
    end if;

    select selling_price, gst_percent into v_unit_price, v_gst_percent
    from public.medicines
    where id = v_medicine_id and store_id = p_store_id and is_active;

    if v_unit_price is null then
      raise exception 'medicine % not found for this store', v_medicine_id;
    end if;

    -- Lock the batch row so concurrent sales can't oversell it.
    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id
    for update;

    if v_batch_qty is null then
      raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
    end if;

    if v_batch_qty < v_quantity then
      raise exception 'insufficient stock in batch %: have %, need %',
        v_batch_id, v_batch_qty, v_quantity;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - v_quantity
    where id = v_batch_id;

    insert into public.sale_items (
      sale_id, medicine_id, batch_id, quantity, unit_price, gst_percent
    ) values (
      v_sale_id, v_medicine_id, v_batch_id, v_quantity, v_unit_price, v_gst_percent
    );

    v_line_total := v_quantity * v_unit_price;
    v_line_gst := round(v_line_total * v_gst_percent / 100, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_cgst := v_cgst + round(v_line_gst / 2, 2);
    v_sgst := v_sgst + round(v_line_gst / 2, 2);
  end loop;

  v_total := v_subtotal - p_discount_amount + v_cgst + v_sgst;

  update public.sales
  set subtotal = v_subtotal,
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      total = v_total,
      amount_paid = p_amount_paid
  where id = v_sale_id;

  v_credit_amount := v_total - p_amount_paid;
  if v_credit_amount > 0 then
    if p_customer_id is null then
      raise exception 'a customer must be selected to sell on credit';
    end if;

    insert into public.customer_credit_transactions (
      store_id, customer_id, sale_id, type, amount, created_by
    ) values (
      p_store_id, p_customer_id, v_sale_id, 'sale_credit', v_credit_amount, (select auth.uid())
    );
  end if;

  return v_sale_id;
end;
$$;

revoke execute on function public.create_sale(
  bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text
) from public, anon;

grant execute on function public.create_sale(
  bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text
) to authenticated;
