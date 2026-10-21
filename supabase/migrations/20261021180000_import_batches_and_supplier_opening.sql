-- 1. Import batches (so a bulk import can be undone) and 2. supplier opening balances (money we already owed a
-- stockist when the store came onto RxSync).
--
-- Customers/suppliers created by an import carry import_batch_id; the opening-balance ledger rows an import writes carry
-- it too. "Undo import" removes the customers/suppliers it created that nobody has used since, and reverses balances it
-- set on people who already existed. Nothing that has real activity (sales, payments, purchases) is ever deleted.

create table if not exists public.import_batches (
  id uuid primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  kind text not null check (kind in ('customers', 'suppliers')),
  source_name text,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references auth.users (id) on delete set null
);
create index if not exists import_batches_store_created_idx on public.import_batches (store_id, created_at desc);
alter table public.import_batches enable row level security;

drop policy if exists import_batches_select on public.import_batches;
create policy import_batches_select on public.import_batches
  for select to authenticated
  using (store_id = (select private.current_store_id()) or (select private.is_platform_admin()));

drop policy if exists import_batches_insert on public.import_batches;
create policy import_batches_insert on public.import_batches
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  );
-- No update/delete policy on purpose: a batch is only ever marked undone by the undo_* functions below.

alter table public.customers add column if not exists import_batch_id uuid references public.import_batches (id) on delete set null;
alter table public.suppliers add column if not exists import_batch_id uuid references public.import_batches (id) on delete set null;
alter table public.customer_credit_transactions add column if not exists import_batch_id uuid references public.import_batches (id) on delete set null;
alter table public.supplier_payable_transactions add column if not exists is_opening boolean not null default false;
alter table public.supplier_payable_transactions add column if not exists import_batch_id uuid references public.import_batches (id) on delete set null;

create index if not exists customers_import_batch_idx on public.customers (import_batch_id) where import_batch_id is not null;
create index if not exists suppliers_import_batch_idx on public.suppliers (import_batch_id) where import_batch_id is not null;
create index if not exists customer_credit_transactions_import_batch_idx on public.customer_credit_transactions (import_batch_id) where import_batch_id is not null;
create index if not exists supplier_payable_transactions_import_batch_idx on public.supplier_payable_transactions (import_batch_id) where import_batch_id is not null;
create index if not exists supplier_payable_transactions_opening_idx on public.supplier_payable_transactions (supplier_id) where is_opening;

-- Same rule as the customer ledger: the app may only write plain payments straight into the supplier ledger.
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
    and is_opening = false
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  );

-- ---------------------------------------------------------------------------
-- set_customer_opening_balances: now also records which import batch wrote a row.
-- ---------------------------------------------------------------------------
create or replace function public.set_customer_opening_balances(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_store_id bigint;
  v_role public.user_role;
  v_item jsonb;
  v_results jsonb := '[]'::jsonb;
  v_customer_id bigint;
  v_cust_store bigint;
  v_amount numeric;
  v_as_of timestamptz;
  v_note text;
  v_batch uuid;
  v_had_opening boolean;
  v_current numeric;
  v_delta numeric;
  v_balance numeric;
begin
  select store_id, role into v_store_id, v_role
  from public.profiles
  where id = v_uid and is_active;

  if v_store_id is null or v_role is null
     or v_role not in ('owner', 'pharmacist', 'accountant', 'platform_admin') then
    raise exception 'not allowed to set opening balances';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be a JSON array';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'too many items in one call (max 500)';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_customer_id := (v_item ->> 'customer_id')::bigint;
      v_amount := round((v_item ->> 'amount')::numeric, 2);
      v_note := nullif(left(trim(coalesce(v_item ->> 'note', '')), 200), '');
      v_batch := nullif(v_item ->> 'batch_id', '')::uuid;

      if v_amount is null or abs(v_amount) >= 100000000 then
        raise exception 'amount must be a number below 10 crore';
      end if;

      if v_batch is not null and not exists (
        select 1 from public.import_batches
        where id = v_batch and store_id = v_store_id and kind = 'customers' and undone_at is null
      ) then
        raise exception 'unknown or finished import batch';
      end if;

      if coalesce(v_item ->> 'as_of', '') <> '' then
        v_as_of := ((v_item ->> 'as_of')::date)::timestamp at time zone 'Asia/Kolkata';
        if v_as_of > now() then
          raise exception 'the "as of" date cannot be in the future';
        end if;
      else
        v_as_of := now();
      end if;

      select store_id into v_cust_store from public.customers where id = v_customer_id for update;
      if v_cust_store is null or v_cust_store <> v_store_id then
        raise exception 'customer % not found for this store', v_customer_id;
      end if;

      select coalesce(sum(amount), 0), count(*) > 0 into v_current, v_had_opening
      from public.customer_credit_transactions
      where customer_id = v_customer_id and is_opening;

      v_delta := v_amount - v_current;

      if v_delta = 0 then
        select credit_balance into v_balance from public.customers where id = v_customer_id;
        v_results := v_results || jsonb_build_object(
          'customer_id', v_customer_id, 'status', 'unchanged', 'balance', v_balance);
      else
        insert into public.customer_credit_transactions (
          store_id, customer_id, type, amount, note, created_by, created_at, is_opening, import_batch_id
        ) values (
          v_store_id, v_customer_id, 'adjustment', v_delta,
          case
            when v_had_opening then 'Opening balance corrected (was ' || v_current::text || ', now ' || v_amount::text || ')'
            else 'Opening balance (brought forward)'
          end || coalesce(' - ' || v_note, ''),
          v_uid, v_as_of, true, v_batch
        );

        insert into public.audit_logs (actor_id, store_id, action, target_id, details)
        values (
          v_uid, v_store_id, 'customer.opening_balance', v_customer_id::text,
          jsonb_build_object('previous', v_current, 'new', v_amount, 'change', v_delta,
                             'as_of', v_as_of, 'note', v_note)
        );

        select credit_balance into v_balance from public.customers where id = v_customer_id;
        v_results := v_results || jsonb_build_object(
          'customer_id', v_customer_id, 'status', 'set', 'balance', v_balance);
      end if;
    exception when others then
      v_results := v_results || jsonb_build_object(
        'customer_id', v_item ->> 'customer_id', 'status', 'error', 'message', sqlerrm);
    end;
  end loop;

  return v_results;
end;
$$;

revoke all on function public.set_customer_opening_balances(jsonb) from public, anon;
grant execute on function public.set_customer_opening_balances(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- set_supplier_opening_balances: the supplier mirror. Positive = we owe the supplier, negative = the supplier holds
-- our advance / owes us. Same "set the whole balance, write only the difference" rule, same roles, same audit trail.
-- ---------------------------------------------------------------------------
create or replace function public.set_supplier_opening_balances(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_store_id bigint;
  v_role public.user_role;
  v_item jsonb;
  v_results jsonb := '[]'::jsonb;
  v_supplier_id bigint;
  v_sup_store bigint;
  v_amount numeric;
  v_as_of timestamptz;
  v_note text;
  v_batch uuid;
  v_had_opening boolean;
  v_current numeric;
  v_delta numeric;
  v_balance numeric;
begin
  select store_id, role into v_store_id, v_role
  from public.profiles
  where id = v_uid and is_active;

  if v_store_id is null or v_role is null
     or v_role not in ('owner', 'pharmacist', 'accountant') then
    raise exception 'not allowed to set opening balances';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be a JSON array';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'too many items in one call (max 500)';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_supplier_id := (v_item ->> 'supplier_id')::bigint;
      v_amount := round((v_item ->> 'amount')::numeric, 2);
      v_note := nullif(left(trim(coalesce(v_item ->> 'note', '')), 200), '');
      v_batch := nullif(v_item ->> 'batch_id', '')::uuid;

      if v_amount is null or abs(v_amount) >= 100000000 then
        raise exception 'amount must be a number below 10 crore';
      end if;

      if v_batch is not null and not exists (
        select 1 from public.import_batches
        where id = v_batch and store_id = v_store_id and kind = 'suppliers' and undone_at is null
      ) then
        raise exception 'unknown or finished import batch';
      end if;

      if coalesce(v_item ->> 'as_of', '') <> '' then
        v_as_of := ((v_item ->> 'as_of')::date)::timestamp at time zone 'Asia/Kolkata';
        if v_as_of > now() then
          raise exception 'the "as of" date cannot be in the future';
        end if;
      else
        v_as_of := now();
      end if;

      select store_id into v_sup_store from public.suppliers where id = v_supplier_id for update;
      if v_sup_store is null or v_sup_store <> v_store_id then
        raise exception 'supplier % not found for this store', v_supplier_id;
      end if;

      select coalesce(sum(amount), 0), count(*) > 0 into v_current, v_had_opening
      from public.supplier_payable_transactions
      where supplier_id = v_supplier_id and is_opening;

      v_delta := v_amount - v_current;

      if v_delta = 0 then
        select payable_balance into v_balance from public.suppliers where id = v_supplier_id;
        v_results := v_results || jsonb_build_object(
          'supplier_id', v_supplier_id, 'status', 'unchanged', 'balance', v_balance);
      else
        insert into public.supplier_payable_transactions (
          store_id, supplier_id, type, amount, note, created_by, created_at, is_opening, import_batch_id
        ) values (
          v_store_id, v_supplier_id, 'adjustment', v_delta,
          case
            when v_had_opening then 'Opening balance corrected (was ' || v_current::text || ', now ' || v_amount::text || ')'
            else 'Opening balance (brought forward)'
          end || coalesce(' - ' || v_note, ''),
          v_uid, v_as_of, true, v_batch
        );

        insert into public.audit_logs (actor_id, store_id, action, target_id, details)
        values (
          v_uid, v_store_id, 'supplier.opening_balance', v_supplier_id::text,
          jsonb_build_object('previous', v_current, 'new', v_amount, 'change', v_delta,
                             'as_of', v_as_of, 'note', v_note)
        );

        select payable_balance into v_balance from public.suppliers where id = v_supplier_id;
        v_results := v_results || jsonb_build_object(
          'supplier_id', v_supplier_id, 'status', 'set', 'balance', v_balance);
      end if;
    exception when others then
      v_results := v_results || jsonb_build_object(
        'supplier_id', v_item ->> 'supplier_id', 'status', 'error', 'message', sqlerrm);
    end;
  end loop;

  return v_results;
end;
$$;

revoke all on function public.set_supplier_opening_balances(jsonb) from public, anon;
grant execute on function public.set_supplier_opening_balances(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Undo an import. Returns {deleted, kept, reversed}.
-- ---------------------------------------------------------------------------
create or replace function public.undo_customer_import(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_store bigint;
  v_role public.user_role;
  v_batch public.import_batches;
  v_c record;
  v_deleted int := 0;
  v_kept int := 0;
  v_reversed int := 0;
begin
  select store_id, role into v_store, v_role from public.profiles where id = v_uid and is_active;
  if v_store is null or v_role is null or v_role not in ('owner', 'pharmacist', 'accountant') then
    raise exception 'not allowed to undo imports';
  end if;

  select * into v_batch from public.import_batches where id = p_batch_id for update;
  if v_batch.id is null or v_batch.store_id <> v_store or v_batch.kind <> 'customers' then
    raise exception 'import not found for this store';
  end if;
  if v_batch.undone_at is not null then
    raise exception 'this import was already undone';
  end if;

  -- Customers this import created: remove only the ones nobody has used (no bill, no payment, nothing but the opening entry).
  for v_c in select id from public.customers where import_batch_id = p_batch_id and store_id = v_store order by id loop
    begin
      if exists (select 1 from public.customer_credit_transactions where customer_id = v_c.id and not is_opening)
         or exists (select 1 from public.sales where customer_id = v_c.id) then
        v_kept := v_kept + 1;
      else
        delete from public.customers where id = v_c.id; -- the opening ledger rows go with it (on delete cascade)
        v_deleted := v_deleted + 1;
      end if;
    exception when foreign_key_violation then
      v_kept := v_kept + 1;
    end;
  end loop;

  -- Balances this import set on customers that already existed: put them back with an opposite opening entry.
  for v_c in
    select t.customer_id, sum(t.amount) as total
    from public.customer_credit_transactions t
    where t.import_batch_id = p_batch_id and t.store_id = v_store
      and not exists (select 1 from public.customers c where c.id = t.customer_id and c.import_batch_id = p_batch_id)
    group by t.customer_id
    having sum(t.amount) <> 0
  loop
    insert into public.customer_credit_transactions (store_id, customer_id, type, amount, note, created_by, is_opening)
    values (v_store, v_c.customer_id, 'adjustment', -v_c.total, 'Opening balance reversed (import undone)', v_uid, true);
    v_reversed := v_reversed + 1;
  end loop;

  update public.import_batches set undone_at = now(), undone_by = v_uid where id = p_batch_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (v_uid, v_store, 'customer.import_undone', p_batch_id::text,
          jsonb_build_object('deleted', v_deleted, 'kept', v_kept, 'reversed', v_reversed, 'source', v_batch.source_name));

  return jsonb_build_object('deleted', v_deleted, 'kept', v_kept, 'reversed', v_reversed);
end;
$$;

revoke all on function public.undo_customer_import(uuid) from public, anon;
grant execute on function public.undo_customer_import(uuid) to authenticated;

create or replace function public.undo_supplier_import(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_store bigint;
  v_role public.user_role;
  v_batch public.import_batches;
  v_s record;
  v_deleted int := 0;
  v_kept int := 0;
  v_reversed int := 0;
begin
  select store_id, role into v_store, v_role from public.profiles where id = v_uid and is_active;
  if v_store is null or v_role is null or v_role not in ('owner', 'pharmacist', 'accountant') then
    raise exception 'not allowed to undo imports';
  end if;

  select * into v_batch from public.import_batches where id = p_batch_id for update;
  if v_batch.id is null or v_batch.store_id <> v_store or v_batch.kind <> 'suppliers' then
    raise exception 'import not found for this store';
  end if;
  if v_batch.undone_at is not null then
    raise exception 'this import was already undone';
  end if;

  for v_s in select id from public.suppliers where import_batch_id = p_batch_id and store_id = v_store order by id loop
    begin
      if exists (select 1 from public.supplier_payable_transactions where supplier_id = v_s.id and not is_opening) then
        v_kept := v_kept + 1;
      else
        delete from public.suppliers where id = v_s.id; -- purchases reference suppliers (restrict), so a used supplier raises and is kept
        v_deleted := v_deleted + 1;
      end if;
    exception when foreign_key_violation then
      v_kept := v_kept + 1;
    end;
  end loop;

  for v_s in
    select t.supplier_id, sum(t.amount) as total
    from public.supplier_payable_transactions t
    where t.import_batch_id = p_batch_id and t.store_id = v_store
      and not exists (select 1 from public.suppliers s where s.id = t.supplier_id and s.import_batch_id = p_batch_id)
    group by t.supplier_id
    having sum(t.amount) <> 0
  loop
    insert into public.supplier_payable_transactions (store_id, supplier_id, type, amount, note, created_by, is_opening)
    values (v_store, v_s.supplier_id, 'adjustment', -v_s.total, 'Opening balance reversed (import undone)', v_uid, true);
    v_reversed := v_reversed + 1;
  end loop;

  update public.import_batches set undone_at = now(), undone_by = v_uid where id = p_batch_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (v_uid, v_store, 'supplier.import_undone', p_batch_id::text,
          jsonb_build_object('deleted', v_deleted, 'kept', v_kept, 'reversed', v_reversed, 'source', v_batch.source_name));

  return jsonb_build_object('deleted', v_deleted, 'kept', v_kept, 'reversed', v_reversed);
end;
$$;

revoke all on function public.undo_supplier_import(uuid) from public, anon;
grant execute on function public.undo_supplier_import(uuid) to authenticated;

-- Recent imports for the "undo" list. SECURITY INVOKER: row-level security already limits everything to the caller's store.
create or replace function public.import_batch_summaries(p_kind text)
returns table (
  id uuid, created_at timestamptz, source_name text, undone_at timestamptz,
  created_by_name text, created_count bigint, balance_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id, b.created_at, b.source_name, b.undone_at, p.full_name,
         case when p_kind = 'customers'
              then (select count(*) from public.customers c where c.import_batch_id = b.id)
              else (select count(*) from public.suppliers s where s.import_batch_id = b.id) end,
         case when p_kind = 'customers'
              then (select count(*) from public.customer_credit_transactions t where t.import_batch_id = b.id)
              else (select count(*) from public.supplier_payable_transactions t where t.import_batch_id = b.id) end
  from public.import_batches b
  left join public.profiles p on p.id = b.created_by
  where b.kind = p_kind
  order by b.created_at desc
  limit 10;
$$;

revoke all on function public.import_batch_summaries(text) from public, anon;
grant execute on function public.import_batch_summaries(text) to authenticated;
