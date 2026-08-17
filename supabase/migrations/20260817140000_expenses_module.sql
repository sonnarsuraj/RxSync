-- ---------------------------------------------------------------------------
-- Store Expense Management Module (दुकान खर्च)
-- Tracks operating expenses: Rent, Staff Salary, Electricity, Tea/Snacks,
-- Logistics/Freight, Packaging, Maintenance, Municipal/Tax, etc.
-- ---------------------------------------------------------------------------

create table if not exists expenses (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade default private.current_store_id(),
  category text not null,
  amount numeric(12, 2) not null check (amount > 0),
  payment_mode payment_mode not null default 'cash',
  expense_date timestamptz not null default now(),
  title text not null,
  note text,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists expenses_store_id_idx on expenses (store_id);
create index if not exists expenses_expense_date_idx on expenses (expense_date);
create index if not exists expenses_category_idx on expenses (category);

alter table expenses enable row level security;

create trigger expenses_set_updated_at before update on expenses
  for each row execute function private.set_updated_at();

-- Platform admin policy
create policy expenses_platform_admin_all on expenses
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

-- Store team CRUD policy
create policy expenses_store_all on expenses
  for all to authenticated
  using (store_id = (select private.current_store_id()))
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
  );
