-- Correction tools batch (2026-10-01): Cancel bill, Edit batch details,
-- Reverse customer/supplier payment. Every one of these is a *correcting*
-- operation, never a destructive one — invoices stay on record (GST
-- compliance), ledger rows are never deleted or rewritten (the balance
-- triggers only ever see new rows), and every action lands in audit_logs.
--
-- Filename timestamp sits after 20261001140000 (already on disk/remote) so
-- `db push` doesn't reject it as out-of-order.

-- ---------------------------------------------------------------------------
-- 1. Cancel bill
-- ---------------------------------------------------------------------------
alter table public.sales
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users (id) on delete set null,
  add column if not exists cancel_reason text;

-- Owner/pharmacist only: a cancel puts the whole bill's cash back out of the
-- drawer, so it's the kind of action that shouldn't be open to every counter
-- login (staff can still use Return Items for a genuine return).
--
-- Refuses a sale that already has any return against it. Mixing the two gets
-- ambiguous fast (did the returned part go back as cash or as Udhaar credit?)
-- — for a partly-returned bill, Return Items on the remaining lines is the
-- unambiguous path.
--
-- Ledger: reverses every customer_credit_transactions row tied to this sale,
-- grouped per customer — update_sale_payment can have moved the bill
-- between customers, leaving reversal rows on the old one, so a single
-- "current customer" reversal would be wrong.
create or replace function public.cancel_sale(
  p_store_id bigint,
  p_sale_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_status public.sale_status;
  v_sale_number text;
  v_item record;
  v_ledger record;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to cancel a sale for this store';
  end if;

  if v_caller_role is null or v_caller_role not in ('owner', 'pharmacist', 'platform_admin') then
    raise exception 'only an owner or pharmacist can cancel a bill';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required to cancel a bill';
  end if;

  select status, sale_number into v_status, v_sale_number
  from public.sales
  where id = p_sale_id and store_id = p_store_id
  for update;

  if v_status is null then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  if v_status <> 'completed' then
    raise exception 'only a completed sale can be cancelled';
  end if;

  if exists (select 1 from public.sale_returns where sale_id = p_sale_id) then
    raise exception 'sale has returns — use Return Items for the remaining lines';
  end if;

  -- Put every unit (paid + free) back on the exact batch it left from.
  for v_item in
    select batch_id, sum(quantity + free_quantity) as qty
    from public.sale_items
    where sale_id = p_sale_id
    group by batch_id
  loop
    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand + v_item.qty
    where id = v_item.batch_id;
  end loop;

  for v_ledger in
    select customer_id, sum(amount) as net
    from public.customer_credit_transactions
    where sale_id = p_sale_id
    group by customer_id
  loop
    if v_ledger.net <> 0 then
      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, note, created_by
      ) values (
        p_store_id, v_ledger.customer_id, p_sale_id, 'adjustment', -v_ledger.net,
        'Bill cancelled ' || v_sale_number, (select auth.uid())
      );
    end if;
  end loop;

  update public.sales
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = (select auth.uid()),
      cancel_reason = trim(p_reason)
  where id = p_sale_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), p_store_id, 'sale.cancel', p_sale_id::text,
    jsonb_build_object('sale_number', v_sale_number, 'reason', trim(p_reason))
  );
end;
$$;

grant execute on function public.cancel_sale(bigint, bigint, text) to authenticated;

-- create_sale_return never checked the sale's status (the UI hid the button,
-- but the RPC itself didn't refuse). Now that cancelled sales exist, a
-- return against one would double-restore stock — block it at the table.
create or replace function private.guard_sale_return_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.sales where id = new.sale_id and status <> 'completed'
  ) then
    raise exception 'cannot return items from a cancelled or returned sale';
  end if;
  return new;
end;
$$;

drop trigger if exists sale_returns_guard_status on public.sale_returns;
create trigger sale_returns_guard_status
  before insert on public.sale_returns
  for each row
  execute function private.guard_sale_return_status();

-- ---------------------------------------------------------------------------
-- 2. Edit batch details (batch no. / expiry / MRP)
-- ---------------------------------------------------------------------------
-- Fixes data-entry typos without faking a purchase or stock adjustment.
-- Deliberately does NOT touch quantity_on_hand (that's Stock Adjustment's
-- job, with its own reason trail) or purchase_price (that comes from the
-- purchase — edit the purchase instead, so COGS stays traceable).
-- update_purchase reverses old lines by batch_id, not batch_no, so a rename
-- here doesn't break a later purchase edit.
create or replace function public.update_batch_details(
  p_batch_id bigint,
  p_batch_no text,
  p_expiry_date date,
  p_mrp numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_old record;
  v_batch_no text := trim(p_batch_no);
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  -- Explicit null check: with no active profile, role is null and
  -- `null not in (...)` is null, which an IF treats as false - the role
  -- check alone would silently pass.
  if v_caller_store_id is null or v_caller_role is null
     or v_caller_role not in ('owner', 'pharmacist', 'platform_admin') then
    raise exception 'only an owner or pharmacist can edit a batch';
  end if;

  select store_id, medicine_id, batch_no, expiry_date, mrp into v_old
  from public.medicine_batches
  where id = p_batch_id
  for update;

  if v_old.store_id is null or v_old.store_id <> v_caller_store_id then
    raise exception 'batch % not found for this store', p_batch_id;
  end if;

  if v_batch_no is null or length(v_batch_no) = 0 then
    raise exception 'batch number is required';
  end if;

  if p_expiry_date is null then
    raise exception 'expiry date is required';
  end if;

  if p_mrp is null or p_mrp < 0 then
    raise exception 'mrp cannot be negative';
  end if;

  if v_batch_no <> v_old.batch_no and exists (
    select 1 from public.medicine_batches
    where medicine_id = v_old.medicine_id and batch_no = v_batch_no and id <> p_batch_id
  ) then
    raise exception 'duplicate batch number for this medicine';
  end if;

  update public.medicine_batches
  set batch_no = v_batch_no,
      expiry_date = p_expiry_date,
      mrp = round(p_mrp, 2),
      updated_at = now()
  where id = p_batch_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_old.store_id, 'batch.update', p_batch_id::text,
    jsonb_build_object(
      'before', jsonb_build_object('batch_no', v_old.batch_no, 'expiry_date', v_old.expiry_date, 'mrp', v_old.mrp),
      'after', jsonb_build_object('batch_no', v_batch_no, 'expiry_date', p_expiry_date, 'mrp', round(p_mrp, 2))
    )
  );
end;
$$;

grant execute on function public.update_batch_details(bigint, text, date, numeric) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Reverse a customer / supplier payment
-- ---------------------------------------------------------------------------
-- A wrongly-entered payment gets an equal-and-opposite 'adjustment' row
-- (never a delete — the balance triggers only apply inserts). reversal_of
-- links the two; its unique index makes a double reversal impossible even
-- under a double-click race.
alter table public.customer_credit_transactions
  add column if not exists reversal_of bigint references public.customer_credit_transactions (id) on delete set null;
create unique index if not exists customer_credit_transactions_reversal_of_key
  on public.customer_credit_transactions (reversal_of) where reversal_of is not null;

alter table public.supplier_payable_transactions
  add column if not exists reversal_of bigint references public.supplier_payable_transactions (id) on delete set null;
create unique index if not exists supplier_payable_transactions_reversal_of_key
  on public.supplier_payable_transactions (reversal_of) where reversal_of is not null;

-- Only standalone payments (no sale_id / purchase_id): a payment taken as
-- part of a bill or purchase is corrected by editing that bill/purchase,
-- which already reconciles its own ledger rows.
create or replace function public.reverse_customer_payment(
  p_transaction_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_tx record;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_role is null
     or v_caller_role not in ('owner', 'pharmacist', 'accountant', 'platform_admin') then
    raise exception 'not allowed to reverse payments';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required to reverse a payment';
  end if;

  select id, store_id, customer_id, sale_id, type, amount into v_tx
  from public.customer_credit_transactions
  where id = p_transaction_id
  for update;

  if v_tx.id is null or v_tx.store_id <> v_caller_store_id then
    raise exception 'payment % not found for this store', p_transaction_id;
  end if;

  if v_tx.type <> 'payment' or v_tx.sale_id is not null then
    raise exception 'only a standalone payment can be reversed';
  end if;

  if exists (select 1 from public.customer_credit_transactions where reversal_of = p_transaction_id) then
    raise exception 'payment already reversed';
  end if;

  insert into public.customer_credit_transactions (
    store_id, customer_id, type, amount, note, created_by, reversal_of
  ) values (
    v_tx.store_id, v_tx.customer_id, 'adjustment', -v_tx.amount,
    'Payment reversed: ' || trim(p_reason), (select auth.uid()), p_transaction_id
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_tx.store_id, 'customer_payment.reverse', p_transaction_id::text,
    jsonb_build_object('customer_id', v_tx.customer_id, 'amount', v_tx.amount, 'reason', trim(p_reason))
  );
end;
$$;

grant execute on function public.reverse_customer_payment(bigint, text) to authenticated;

create or replace function public.reverse_supplier_payment(
  p_transaction_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_tx record;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_role is null
     or v_caller_role not in ('owner', 'pharmacist', 'accountant', 'platform_admin') then
    raise exception 'not allowed to reverse payments';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required to reverse a payment';
  end if;

  select id, store_id, supplier_id, purchase_id, type, amount into v_tx
  from public.supplier_payable_transactions
  where id = p_transaction_id
  for update;

  if v_tx.id is null or v_tx.store_id <> v_caller_store_id then
    raise exception 'payment % not found for this store', p_transaction_id;
  end if;

  if v_tx.type <> 'payment' or v_tx.purchase_id is not null then
    raise exception 'only a standalone payment can be reversed';
  end if;

  if exists (select 1 from public.supplier_payable_transactions where reversal_of = p_transaction_id) then
    raise exception 'payment already reversed';
  end if;

  insert into public.supplier_payable_transactions (
    store_id, supplier_id, type, amount, note, created_by, reversal_of
  ) values (
    v_tx.store_id, v_tx.supplier_id, 'adjustment', -v_tx.amount,
    'Payment reversed: ' || trim(p_reason), (select auth.uid()), p_transaction_id
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_tx.store_id, 'supplier_payment.reverse', p_transaction_id::text,
    jsonb_build_object('supplier_id', v_tx.supplier_id, 'amount', v_tx.amount, 'reason', trim(p_reason))
  );
end;
$$;

grant execute on function public.reverse_supplier_payment(bigint, text) to authenticated;
