-- Row-Level Security for every tenant-scoped table, backed by SECURITY
-- DEFINER helper functions in a `private` schema (not exposed to the Data
-- API, so it can only be invoked from SQL — RLS policies, triggers, other
-- functions — never directly by a client).
--
-- Verified against https://supabase.com/docs/guides/database/postgres/row-level-security:
-- helper functions stay callable by `authenticated` (EXECUTE is not revoked
-- from it) — only schema non-exposure keeps them off the public API surface.

create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER: bypass RLS internally so they can look
-- up the caller's own profile without recursing into profiles' own RLS
-- policies; each one is `stable` and wrapped in `(select ...)` at call sites
-- so the planner evaluates it once per statement, not once per row).
-- ---------------------------------------------------------------------------

create or replace function private.current_store_id()
returns bigint
language sql
security definer
stable
set search_path = ''
as $$
  select store_id from public.profiles where id = (select auth.uid());
$$;

create or replace function private.current_role()
returns public.user_role
language sql
security definer
stable
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create or replace function private.is_platform_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'platform_admin'
  );
$$;

-- Inventory-editing roles, per requirements: staff can bill but not alter
-- inventory; owner/pharmacist manage stock.
create or replace function private.can_edit_inventory()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('owner', 'pharmacist')
  );
$$;

-- ---------------------------------------------------------------------------
-- stores
-- ---------------------------------------------------------------------------

alter table stores enable row level security;

create policy stores_platform_admin_all on stores
  for all
  to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy stores_select_own on stores
  for select
  to authenticated
  using (id = (select private.current_store_id()));

-- ---------------------------------------------------------------------------
-- profiles
-- (fine-grained protection against self privilege-escalation on role/
-- store_id/is_active is added as a trigger in the next migration, once the
-- helper functions above exist to call.)
-- ---------------------------------------------------------------------------

alter table profiles enable row level security;

create policy profiles_platform_admin_all on profiles
  for all
  to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy profiles_select_same_store on profiles
  for select
  to authenticated
  using (store_id = (select private.current_store_id()));

create policy profiles_update_own_or_owner_managed on profiles
  for update
  to authenticated
  using (
    id = (select auth.uid())
    or (
      store_id = (select private.current_store_id())
      and (select private.current_role()) = 'owner'
    )
  )
  with check (
    id = (select auth.uid())
    or (
      store_id = (select private.current_store_id())
      and (select private.current_role()) = 'owner'
    )
  );

-- ---------------------------------------------------------------------------
-- suppliers (inventory-adjacent: owner/pharmacist write, whole store reads)
-- ---------------------------------------------------------------------------

alter table suppliers enable row level security;

create policy suppliers_platform_admin_all on suppliers
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy suppliers_select_same_store on suppliers
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy suppliers_write_same_store on suppliers
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

create policy suppliers_update_same_store on suppliers
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

create policy suppliers_delete_same_store on suppliers
  for delete to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

-- ---------------------------------------------------------------------------
-- customers (any active store staff can create/update — billing needs this)
-- ---------------------------------------------------------------------------

alter table customers enable row level security;

create policy customers_platform_admin_all on customers
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy customers_select_same_store on customers
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy customers_write_same_store on customers
  for insert to authenticated
  with check (store_id = (select private.current_store_id()));

create policy customers_update_same_store on customers
  for update to authenticated
  using (store_id = (select private.current_store_id()))
  with check (store_id = (select private.current_store_id()));

-- Note: customers.credit_balance is only ever changed by the
-- private.apply_credit_transaction trigger (next migration), never directly
-- — there is deliberately no client-facing way to satisfy that via RLS alone.

-- ---------------------------------------------------------------------------
-- medicines & medicine_batches (owner/pharmacist write, whole store reads)
-- ---------------------------------------------------------------------------

alter table medicines enable row level security;

create policy medicines_platform_admin_all on medicines
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy medicines_select_same_store on medicines
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy medicines_write_same_store on medicines
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

create policy medicines_update_same_store on medicines
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

create policy medicines_delete_same_store on medicines
  for delete to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

alter table medicine_batches enable row level security;

create policy medicine_batches_platform_admin_all on medicine_batches
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy medicine_batches_select_same_store on medicine_batches
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy medicine_batches_write_same_store on medicine_batches
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

create policy medicine_batches_update_same_store on medicine_batches
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

-- Note: sales deduct stock via the SECURITY DEFINER public.create_sale
-- function (next migration), which bypasses this write policy deliberately
-- so billing staff can sell without holding direct inventory-edit rights.

-- ---------------------------------------------------------------------------
-- purchases & purchase_items (owner/pharmacist only — stock-in)
-- ---------------------------------------------------------------------------

alter table purchases enable row level security;

create policy purchases_platform_admin_all on purchases
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy purchases_select_same_store on purchases
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy purchases_write_same_store on purchases
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
    and user_id = (select auth.uid())
  );

create policy purchases_update_same_store on purchases
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private.can_edit_inventory())
  );

alter table purchase_items enable row level security;

create policy purchase_items_platform_admin_all on purchase_items
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy purchase_items_select_same_store on purchase_items
  for select to authenticated
  using (
    exists (
      select 1 from purchases p
      where p.id = purchase_items.purchase_id
        and p.store_id = (select private.current_store_id())
    )
  );

create policy purchase_items_write_same_store on purchase_items
  for insert to authenticated
  with check (
    (select private.can_edit_inventory())
    and exists (
      select 1 from purchases p
      where p.id = purchase_items.purchase_id
        and p.store_id = (select private.current_store_id())
    )
  );

-- ---------------------------------------------------------------------------
-- sales & sale_items
-- Read access is broad (any store member — accountant/reports need this);
-- direct writes are intentionally NOT granted here. All sale creation goes
-- through public.create_sale (next migration) so stock deduction and the
-- credit ledger stay atomic and consistent.
-- ---------------------------------------------------------------------------

alter table sales enable row level security;

create policy sales_platform_admin_all on sales
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy sales_select_same_store on sales
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy sales_update_same_store on sales
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.current_role()) in ('owner', 'pharmacist', 'accountant')
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private.current_role()) in ('owner', 'pharmacist', 'accountant')
  );

alter table sale_items enable row level security;

create policy sale_items_platform_admin_all on sale_items
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy sale_items_select_same_store on sale_items
  for select to authenticated
  using (
    exists (
      select 1 from sales s
      where s.id = sale_items.sale_id
        and s.store_id = (select private.current_store_id())
    )
  );

-- ---------------------------------------------------------------------------
-- customer_credit_transactions ("udhaar" ledger)
-- Payments (type = 'payment') can be recorded directly by store staff;
-- sale_credit rows are only ever inserted by public.create_sale.
-- ---------------------------------------------------------------------------

alter table customer_credit_transactions enable row level security;

create policy credit_txn_platform_admin_all on customer_credit_transactions
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy credit_txn_select_same_store on customer_credit_transactions
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy credit_txn_insert_payment_same_store on customer_credit_transactions
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and type = 'payment'
    and created_by = (select auth.uid())
  );
