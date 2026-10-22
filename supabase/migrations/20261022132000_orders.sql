-- Orders: shortbook (things customers asked for that we did not have), purchase orders and their lines.
-- Purely additive. Purchase orders do NOT touch stock: stock only changes through the normal Purchases flow.
-- PO numbers are allocated by the app (max + 1) and protected by the unique (store_id, po_number) index; the app retries
-- on a unique violation, so two people creating a PO at once cannot get the same number.

create table if not exists public.shortbook_entries (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  medicine_id bigint references public.medicines (id) on delete set null,
  item_name text not null check (char_length(btrim(item_name)) between 1 and 200),
  quantity numeric(12, 2) not null default 1 check (quantity > 0),
  customer_id bigint references public.customers (id) on delete set null,
  customer_name text,
  customer_phone text,
  notify_when_available boolean not null default false,
  note text,
  status text not null default 'open' check (status in ('open', 'ordered', 'fulfilled', 'dismissed')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shortbook_entries_store_status_idx on public.shortbook_entries (store_id, status, created_at desc);
create index if not exists shortbook_entries_medicine_idx on public.shortbook_entries (medicine_id) where medicine_id is not null;
alter table public.shortbook_entries enable row level security;

drop policy if exists shortbook_entries_select on public.shortbook_entries;
create policy shortbook_entries_select on public.shortbook_entries
  for select to authenticated
  using (store_id = (select private.current_store_id()));

drop policy if exists shortbook_entries_insert on public.shortbook_entries;
create policy shortbook_entries_insert on public.shortbook_entries
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role, 'staff'::public.user_role)
  );

drop policy if exists shortbook_entries_update on public.shortbook_entries;
create policy shortbook_entries_update on public.shortbook_entries
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  )
  with check (store_id = (select private.current_store_id()));

drop policy if exists shortbook_entries_delete on public.shortbook_entries;
create policy shortbook_entries_delete on public.shortbook_entries
  for delete to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  );

create table if not exists public.purchase_orders (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  supplier_id bigint references public.suppliers (id) on delete set null,
  po_number text not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'partial', 'received', 'cancelled')),
  expected_on date,
  notes text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists purchase_orders_store_po_number_key on public.purchase_orders (store_id, po_number);
create index if not exists purchase_orders_store_created_idx on public.purchase_orders (store_id, created_at desc);
create index if not exists purchase_orders_supplier_idx on public.purchase_orders (supplier_id) where supplier_id is not null;
alter table public.purchase_orders enable row level security;

create table if not exists public.purchase_order_items (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  po_id bigint not null references public.purchase_orders (id) on delete cascade,
  medicine_id bigint references public.medicines (id) on delete set null,
  item_name text not null check (char_length(btrim(item_name)) between 1 and 200),
  ordered_qty numeric(12, 2) not null check (ordered_qty > 0),
  received_qty numeric(12, 2) not null default 0 check (received_qty >= 0),
  rate numeric(12, 2) check (rate is null or rate >= 0),
  created_at timestamptz not null default now()
);
create index if not exists purchase_order_items_po_idx on public.purchase_order_items (po_id);
create index if not exists purchase_order_items_store_idx on public.purchase_order_items (store_id);
alter table public.purchase_order_items enable row level security;

-- Purchase orders carry rates (purchase cost), so only the roles that may see purchase cost can read or write them.
drop policy if exists purchase_orders_all on public.purchase_orders;
create policy purchase_orders_all on public.purchase_orders
  for all to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  );

drop policy if exists purchase_order_items_all on public.purchase_order_items;
create policy purchase_order_items_all on public.purchase_order_items
  for all to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
  )
  with check (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
    and exists (select 1 from public.purchase_orders po where po.id = po_id and po.store_id = purchase_order_items.store_id)
  );
