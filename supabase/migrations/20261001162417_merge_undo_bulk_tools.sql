-- Second correction/flexibility batch (2026-10-01): customer deactivate +
-- merge, medicine merge, undo stock adjustment, bulk medicine updates.
-- Same rules as 20261001151731: correcting operations only, role-checked
-- inside SECURITY DEFINER RPCs, every action written to audit_logs.

-- ---------------------------------------------------------------------------
-- 1. Customers: deactivate (hide from pickers, keep history)
-- ---------------------------------------------------------------------------
alter table public.customers
  add column if not exists is_active boolean not null default true;

-- ---------------------------------------------------------------------------
-- 2. Ledger rows that move between customers carry their balance with them
-- ---------------------------------------------------------------------------
-- customers.credit_balance is only ever maintained by the AFTER INSERT
-- trigger on customer_credit_transactions. merge_customers re-points ledger
-- rows (UPDATE customer_id), which that trigger never sees — this one moves
-- the row's amount from the old customer's balance to the new one. It runs
-- at trigger depth 1, so its own UPDATE on customers reaches the balance
-- guard at depth 2 and is allowed, exactly like apply_credit_transaction.
create or replace function private.move_credit_transaction()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.customer_id is distinct from old.customer_id or new.amount is distinct from old.amount then
    update public.customers set credit_balance = credit_balance - old.amount where id = old.customer_id;
    update public.customers set credit_balance = credit_balance + new.amount where id = new.customer_id;
  end if;
  return new;
end;
$$;

drop trigger if exists customer_credit_transactions_move on public.customer_credit_transactions;
create trigger customer_credit_transactions_move
  after update of customer_id, amount on public.customer_credit_transactions
  for each row
  execute function private.move_credit_transaction();

-- ---------------------------------------------------------------------------
-- 3. Merge duplicate customers
-- ---------------------------------------------------------------------------
-- Moves every bill and every ledger row from source to target (balances
-- follow via the trigger above), fills target's blank contact fields from
-- source, then deletes the now-empty source.
create or replace function public.merge_customers(
  p_source_id bigint,
  p_target_id bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_source record;
  v_target record;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_role is null
     or v_caller_role not in ('owner', 'pharmacist', 'platform_admin') then
    raise exception 'only an owner or pharmacist can merge customers';
  end if;

  if p_source_id = p_target_id then
    raise exception 'cannot merge a customer into itself';
  end if;

  -- Lock in id order so two concurrent merges can't deadlock.
  perform 1 from public.customers
  where id in (p_source_id, p_target_id)
  order by id
  for update;

  select * into v_source from public.customers where id = p_source_id and store_id = v_caller_store_id;
  select * into v_target from public.customers where id = p_target_id and store_id = v_caller_store_id;

  if v_source.id is null or v_target.id is null then
    raise exception 'customer not found for this store';
  end if;

  update public.sales set customer_id = p_target_id where customer_id = p_source_id;
  update public.customer_credit_transactions set customer_id = p_target_id where customer_id = p_source_id;

  update public.customers
  set phone = coalesce(phone, v_source.phone),
      address = coalesce(address, v_source.address),
      area = coalesce(area, v_source.area),
      gst_number = coalesce(gst_number, v_source.gst_number),
      fssai_number = coalesce(fssai_number, v_source.fssai_number),
      is_active = true
  where id = p_target_id;

  delete from public.customers where id = p_source_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_caller_store_id, 'customer.merge', p_target_id::text,
    jsonb_build_object(
      'source_id', p_source_id, 'source_name', v_source.name, 'source_phone', v_source.phone,
      'source_balance', v_source.credit_balance, 'target_name', v_target.name
    )
  );
end;
$$;

grant execute on function public.merge_customers(bigint, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Merge duplicate medicines
-- ---------------------------------------------------------------------------
-- Typical cause: the same product imported twice under slightly different
-- names. Every reference (sale/purchase/return items, stock adjustments,
-- batches) moves to the target; a batch_no both medicines share becomes one
-- batch (quantities added, every row pointing at the source batch re-pointed
-- first). Refuses when pack size or unit differs — merging "10 tablets per
-- strip" stock into "15 per strip" would silently mis-count every unit.
create or replace function public.merge_medicines(
  p_source_id bigint,
  p_target_id bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_source record;
  v_target record;
  v_batch record;
  v_target_batch_id bigint;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or not (select private.can_edit_inventory()) then
    raise exception 'only an owner or pharmacist can merge medicines';
  end if;

  if p_source_id = p_target_id then
    raise exception 'cannot merge a medicine into itself';
  end if;

  perform 1 from public.medicines
  where id in (p_source_id, p_target_id)
  order by id
  for update;

  select * into v_source from public.medicines where id = p_source_id and store_id = v_caller_store_id;
  select * into v_target from public.medicines where id = p_target_id and store_id = v_caller_store_id;

  if v_source.id is null or v_target.id is null then
    raise exception 'medicine not found for this store';
  end if;

  if v_source.pack_size is distinct from v_target.pack_size
     or v_source.unit_label is distinct from v_target.unit_label then
    raise exception 'pack size or unit differs between the two medicines';
  end if;

  for v_batch in
    select * from public.medicine_batches where medicine_id = p_source_id for update
  loop
    select id into v_target_batch_id
    from public.medicine_batches
    where medicine_id = p_target_id and batch_no = v_batch.batch_no
    for update;

    if v_target_batch_id is null then
      update public.medicine_batches set medicine_id = p_target_id, updated_at = now() where id = v_batch.id;
    else
      update public.sale_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.purchase_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.stock_adjustments set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.sale_return_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.purchase_return_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_batch.quantity_on_hand,
          mrp = case when mrp > 0 then mrp else v_batch.mrp end,
          updated_at = now()
      where id = v_target_batch_id;
      delete from public.medicine_batches where id = v_batch.id;
    end if;
  end loop;

  update public.sale_items set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.purchase_items set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.stock_adjustments set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.sale_return_items set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.purchase_return_items set medicine_id = p_target_id where medicine_id = p_source_id;

  delete from public.medicines where id = p_source_id;

  -- Barcode is unique per store, so it can only move after the source row
  -- is gone.
  update public.medicines
  set barcode = coalesce(barcode, v_source.barcode),
      generic_name = coalesce(generic_name, v_source.generic_name),
      company = coalesce(company, v_source.company),
      hsn_code = coalesce(hsn_code, v_source.hsn_code),
      is_active = true
  where id = p_target_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_caller_store_id, 'medicine.merge', p_target_id::text,
    jsonb_build_object('source_id', p_source_id, 'source_name', v_source.name, 'target_name', v_target.name)
  );
end;
$$;

grant execute on function public.merge_medicines(bigint, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Undo a stock adjustment
-- ---------------------------------------------------------------------------
alter table public.stock_adjustments
  add column if not exists reversal_of bigint references public.stock_adjustments (id) on delete set null;
create unique index if not exists stock_adjustments_reversal_of_key
  on public.stock_adjustments (reversal_of) where reversal_of is not null;

create or replace function public.undo_stock_adjustment(
  p_adjustment_id bigint,
  p_reason text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_adj record;
  v_batch_qty integer;
  v_new_id bigint;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or not (select private.can_edit_inventory()) then
    raise exception 'not authorized to adjust stock';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required';
  end if;

  select * into v_adj
  from public.stock_adjustments
  where id = p_adjustment_id and store_id = v_caller_store_id
  for update;

  if v_adj.id is null then
    raise exception 'adjustment % not found for this store', p_adjustment_id;
  end if;

  if v_adj.reversal_of is not null then
    raise exception 'an undo entry cannot itself be undone';
  end if;

  if exists (select 1 from public.stock_adjustments where reversal_of = p_adjustment_id) then
    raise exception 'adjustment already undone';
  end if;

  select quantity_on_hand into v_batch_qty
  from public.medicine_batches
  where id = v_adj.batch_id
  for update;

  if v_batch_qty - v_adj.quantity_delta < 0 then
    raise exception 'insufficient stock to undo: batch has %', v_batch_qty;
  end if;

  update public.medicine_batches
  set quantity_on_hand = quantity_on_hand - v_adj.quantity_delta
  where id = v_adj.batch_id;

  insert into public.stock_adjustments (
    store_id, medicine_id, batch_id, quantity_delta, reason, note, created_by, reversal_of
  ) values (
    v_adj.store_id, v_adj.medicine_id, v_adj.batch_id, -v_adj.quantity_delta, 'correction',
    'Undo of #' || p_adjustment_id || ': ' || trim(p_reason), (select auth.uid()), p_adjustment_id
  ) returning id into v_new_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_adj.store_id, 'stock_adjustment.undo', p_adjustment_id::text,
    jsonb_build_object('quantity_delta', v_adj.quantity_delta, 'reason', trim(p_reason))
  );

  return v_new_id;
end;
$$;

grant execute on function public.undo_stock_adjustment(bigint, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Bulk medicine updates
-- ---------------------------------------------------------------------------
-- p_action: 'deactivate' | 'gst' (p_value in 0/5/18) | 'price_percent'
-- (p_value = % change, -90..200). A raised price is capped at the lowest MRP
-- among the medicine's in-stock batches — create_sale refuses to sell above
-- a batch's MRP, so an uncapped bulk raise would break billing for that item.
-- Returns {updated, capped}.
create or replace function public.bulk_update_medicines(
  p_ids bigint[],
  p_action text,
  p_value numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_updated integer := 0;
  v_capped integer := 0;
  v_med record;
  v_new_price numeric(10, 2);
  v_cap numeric(10, 2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or not (select private.can_edit_inventory()) then
    raise exception 'only an owner or pharmacist can bulk-edit medicines';
  end if;

  if p_ids is null or array_length(p_ids, 1) is null or array_length(p_ids, 1) > 500 then
    raise exception 'select between 1 and 500 medicines';
  end if;

  if p_action = 'deactivate' then
    update public.medicines set is_active = false
    where id = any(p_ids) and store_id = v_caller_store_id and is_active;
    get diagnostics v_updated = row_count;

  elsif p_action = 'gst' then
    if p_value is null or p_value not in (0, 5, 18) then
      raise exception 'gst must be 0, 5 or 18';
    end if;
    update public.medicines set gst_percent = p_value
    where id = any(p_ids) and store_id = v_caller_store_id;
    get diagnostics v_updated = row_count;

  elsif p_action = 'price_percent' then
    if p_value is null or p_value < -90 or p_value > 200 or p_value = 0 then
      raise exception 'price change must be between -90%% and 200%%';
    end if;
    for v_med in
      select id, selling_price from public.medicines
      where id = any(p_ids) and store_id = v_caller_store_id
      for update
    loop
      v_new_price := round(v_med.selling_price * (1 + p_value / 100), 2);
      select min(mrp) into v_cap
      from public.medicine_batches
      where medicine_id = v_med.id and quantity_on_hand > 0 and mrp > 0;
      if v_cap is not null and v_new_price > v_cap then
        v_new_price := v_cap;
        v_capped := v_capped + 1;
      end if;
      update public.medicines set selling_price = v_new_price where id = v_med.id;
      v_updated := v_updated + 1;
    end loop;

  else
    raise exception 'unknown bulk action %', p_action;
  end if;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_caller_store_id, 'medicine.bulk_' || p_action, null,
    jsonb_build_object('ids', to_jsonb(p_ids), 'value', p_value, 'updated', v_updated, 'capped', v_capped)
  );

  return jsonb_build_object('updated', v_updated, 'capped', v_capped);
end;
$$;

grant execute on function public.bulk_update_medicines(bigint[], text, numeric) to authenticated;
