-- Customers plus: health profile columns, promise-to-pay, health service (BP / sugar / weight ...) log.
-- Additive only. The existing customers_update policy is column-agnostic (store-scoped), so the new columns are
-- writable by exactly the same people as today and no policy on customers is touched.

alter table public.customers add column if not exists date_of_birth date;
alter table public.customers add column if not exists allergies text;
alter table public.customers add column if not exists conditions text;
alter table public.customers add column if not exists profile_notes text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'customers_allergies_len') then
    alter table public.customers add constraint customers_allergies_len check (allergies is null or char_length(allergies) <= 500);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_conditions_len') then
    alter table public.customers add constraint customers_conditions_len check (conditions is null or char_length(conditions) <= 500);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_profile_notes_len') then
    alter table public.customers add constraint customers_profile_notes_len check (profile_notes is null or char_length(profile_notes) <= 1000);
  end if;
end $$;

-- ---------------------------------------------------------------------------
create table if not exists public.customer_promises (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  customer_id bigint not null references public.customers (id) on delete cascade,
  promised_amount numeric(12, 2) not null check (promised_amount > 0),
  promised_on date not null,
  status text not null default 'pending' check (status in ('pending', 'kept', 'missed', 'cancelled')),
  note text check (note is null or char_length(note) <= 300),
  resolved_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists customer_promises_store_status_idx on public.customer_promises (store_id, status, promised_on);
create index if not exists customer_promises_customer_idx on public.customer_promises (customer_id, promised_on desc);

create table if not exists public.health_service_log (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  customer_id bigint references public.customers (id) on delete set null,
  customer_name text check (customer_name is null or char_length(customer_name) <= 120),
  service_type text not null check (service_type in ('bp', 'sugar', 'weight', 'temperature', 'other')),
  reading text check (reading is null or char_length(reading) <= 60),
  charged_amount numeric(12, 2) not null default 0 check (charged_amount >= 0),
  recorded_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists health_service_log_store_recorded_idx on public.health_service_log (store_id, recorded_at desc);

-- ---------------------------------------------------------------------------
-- RLS: every member of the store reads, adds and updates (counter staff take BP readings and note promises);
-- deleting rows is for owner / pharmacist / accountant. Same helper functions as the other store-scoped tables.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['customer_promises', 'health_service_log'] loop
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (store_id = (select private.current_store_id()))',
      t || '_select', t);

    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format(
      $p$create policy %I on public.%I for insert to authenticated with check (
        store_id = (select private.current_store_id())
        and (created_by is null or created_by = (select auth.uid()))
      )$p$, t || '_insert', t);

    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      $p$create policy %I on public.%I for update to authenticated
        using (store_id = (select private.current_store_id()))
        with check (store_id = (select private.current_store_id()))$p$, t || '_update', t);

    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      $p$create policy %I on public.%I for delete to authenticated
        using (store_id = (select private.current_store_id())
               and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role))$p$, t || '_delete', t);

    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- A promise must belong to a customer of the same store (the FK alone would allow a cross-store customer id).
create or replace function private.guard_promise_customer()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not exists (select 1 from public.customers c where c.id = new.customer_id and c.store_id = new.store_id) then
    raise exception 'customer does not belong to this store';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_promise_customer() from public, anon;

drop trigger if exists customer_promises_guard_customer on public.customer_promises;
create trigger customer_promises_guard_customer
  before insert or update of customer_id, store_id on public.customer_promises
  for each row execute function private.guard_promise_customer();

drop trigger if exists health_service_log_guard_customer on public.health_service_log;
create or replace function private.guard_health_customer()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if new.customer_id is not null
     and not exists (select 1 from public.customers c where c.id = new.customer_id and c.store_id = new.store_id) then
    raise exception 'customer does not belong to this store';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_health_customer() from public, anon;
create trigger health_service_log_guard_customer
  before insert or update of customer_id, store_id on public.health_service_log
  for each row execute function private.guard_health_customer();
