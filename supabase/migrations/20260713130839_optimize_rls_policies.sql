-- Fixes from `supabase db advisors` run against 20260713125119:
--
-- 1. multiple_permissive_policies (WARN, every table): each table had a
--    blanket "<table>_platform_admin_all" FOR ALL policy alongside separate
--    store-scoped policies. Two permissive policies matching the same role
--    + action forces Postgres to evaluate both on every query. Fixed by
--    dropping the blanket policy and OR-ing private.is_platform_admin()
--    directly into a single policy per action instead.
--
-- 2. unindexed_foreign_keys (INFO): stores.created_by and
--    customer_credit_transactions.created_by had no covering index.
--
-- (unused_index findings from that run are expected on a brand-new table
-- with zero query history and are not addressed here.)

-- ---------------------------------------------------------------------------
-- Missing FK indexes
-- ---------------------------------------------------------------------------

create index stores_created_by_idx on stores (created_by);
create index customer_credit_transactions_created_by_idx
  on customer_credit_transactions (created_by);

-- ---------------------------------------------------------------------------
-- stores
-- ---------------------------------------------------------------------------

drop policy stores_platform_admin_all on stores;
drop policy stores_select_own on stores;

create policy stores_select on stores
  for select to authenticated
  using ((select private.is_platform_admin()) or id = (select private.current_store_id()));

create policy stores_admin_insert on stores
  for insert to authenticated
  with check ((select private.is_platform_admin()));

create policy stores_admin_update on stores
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy stores_admin_delete on stores
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

drop policy profiles_platform_admin_all on profiles;
drop policy profiles_select_same_store on profiles;
drop policy profiles_update_own_or_owner_managed on profiles;

create policy profiles_select on profiles
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy profiles_update on profiles
  for update to authenticated
  using (
    (select private.is_platform_admin())
    or id = (select auth.uid())
    or (
      store_id = (select private.current_store_id())
      and (select private.current_role()) = 'owner'
    )
  )
  with check (
    (select private.is_platform_admin())
    or id = (select auth.uid())
    or (
      store_id = (select private.current_store_id())
      and (select private.current_role()) = 'owner'
    )
  );

create policy profiles_admin_insert on profiles
  for insert to authenticated
  with check ((select private.is_platform_admin()));

create policy profiles_admin_delete on profiles
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- suppliers
-- ---------------------------------------------------------------------------

drop policy suppliers_platform_admin_all on suppliers;
drop policy suppliers_select_same_store on suppliers;
drop policy suppliers_write_same_store on suppliers;
drop policy suppliers_update_same_store on suppliers;
drop policy suppliers_delete_same_store on suppliers;

create policy suppliers_select on suppliers
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy suppliers_insert on suppliers
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

create policy suppliers_update on suppliers
  for update to authenticated
  using (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  )
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

create policy suppliers_delete on suppliers
  for delete to authenticated
  using (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

-- ---------------------------------------------------------------------------
-- customers
-- ---------------------------------------------------------------------------

drop policy customers_platform_admin_all on customers;
drop policy customers_select_same_store on customers;
drop policy customers_write_same_store on customers;
drop policy customers_update_same_store on customers;

create policy customers_select on customers
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy customers_insert on customers
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy customers_update on customers
  for update to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  )
  with check (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy customers_admin_delete on customers
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- medicines
-- ---------------------------------------------------------------------------

drop policy medicines_platform_admin_all on medicines;
drop policy medicines_select_same_store on medicines;
drop policy medicines_write_same_store on medicines;
drop policy medicines_update_same_store on medicines;
drop policy medicines_delete_same_store on medicines;

create policy medicines_select on medicines
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy medicines_insert on medicines
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

create policy medicines_update on medicines
  for update to authenticated
  using (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  )
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

create policy medicines_delete on medicines
  for delete to authenticated
  using (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

-- ---------------------------------------------------------------------------
-- medicine_batches
-- ---------------------------------------------------------------------------

drop policy medicine_batches_platform_admin_all on medicine_batches;
drop policy medicine_batches_select_same_store on medicine_batches;
drop policy medicine_batches_write_same_store on medicine_batches;
drop policy medicine_batches_update_same_store on medicine_batches;

create policy medicine_batches_select on medicine_batches
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy medicine_batches_insert on medicine_batches
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

create policy medicine_batches_update on medicine_batches
  for update to authenticated
  using (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  )
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

create policy medicine_batches_admin_delete on medicine_batches
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- purchases
-- ---------------------------------------------------------------------------

drop policy purchases_platform_admin_all on purchases;
drop policy purchases_select_same_store on purchases;
drop policy purchases_write_same_store on purchases;
drop policy purchases_update_same_store on purchases;

create policy purchases_select on purchases
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy purchases_insert on purchases
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
      and user_id = (select auth.uid())
    )
  );

create policy purchases_update on purchases
  for update to authenticated
  using (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  )
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.can_edit_inventory())
    )
  );

create policy purchases_admin_delete on purchases
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- purchase_items
-- ---------------------------------------------------------------------------

drop policy purchase_items_platform_admin_all on purchase_items;
drop policy purchase_items_select_same_store on purchase_items;
drop policy purchase_items_write_same_store on purchase_items;

create policy purchase_items_select on purchase_items
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or exists (
      select 1 from purchases p
      where p.id = purchase_items.purchase_id
        and p.store_id = (select private.current_store_id())
    )
  );

create policy purchase_items_insert on purchase_items
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      (select private.can_edit_inventory())
      and exists (
        select 1 from purchases p
        where p.id = purchase_items.purchase_id
          and p.store_id = (select private.current_store_id())
      )
    )
  );

create policy purchase_items_admin_update on purchase_items
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy purchase_items_admin_delete on purchase_items
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- sales
-- ---------------------------------------------------------------------------

drop policy sales_platform_admin_all on sales;
drop policy sales_select_same_store on sales;
drop policy sales_update_same_store on sales;

create policy sales_select on sales
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy sales_update on sales
  for update to authenticated
  using (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.current_role()) in ('owner', 'pharmacist', 'accountant')
    )
  )
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and (select private.current_role()) in ('owner', 'pharmacist', 'accountant')
    )
  );

-- Regular sale creation always goes through public.create_sale (SECURITY
-- DEFINER, bypasses RLS internally) — this policy only covers a platform
-- admin inserting/correcting a row directly, e.g. for support purposes.
create policy sales_admin_insert on sales
  for insert to authenticated
  with check ((select private.is_platform_admin()));

create policy sales_admin_delete on sales
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- sale_items
-- ---------------------------------------------------------------------------

drop policy sale_items_platform_admin_all on sale_items;
drop policy sale_items_select_same_store on sale_items;

create policy sale_items_select on sale_items
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or exists (
      select 1 from sales s
      where s.id = sale_items.sale_id
        and s.store_id = (select private.current_store_id())
    )
  );

create policy sale_items_admin_insert on sale_items
  for insert to authenticated
  with check ((select private.is_platform_admin()));

create policy sale_items_admin_update on sale_items
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy sale_items_admin_delete on sale_items
  for delete to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- customer_credit_transactions
-- ---------------------------------------------------------------------------

drop policy credit_txn_platform_admin_all on customer_credit_transactions;
drop policy credit_txn_select_same_store on customer_credit_transactions;
drop policy credit_txn_insert_payment_same_store on customer_credit_transactions;

create policy credit_txn_select on customer_credit_transactions
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or store_id = (select private.current_store_id())
  );

create policy credit_txn_insert on customer_credit_transactions
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and type = 'payment'
      and created_by = (select auth.uid())
    )
  );

create policy credit_txn_admin_update on customer_credit_transactions
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy credit_txn_admin_delete on customer_credit_transactions
  for delete to authenticated
  using ((select private.is_platform_admin()));
