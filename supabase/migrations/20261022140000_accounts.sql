-- Accounts pack: daily cash book (counted drawer per day, lockable), post-dated cheques register, supplier credit days.
-- Additive only. Everyone in the store reads; owner / accountant write.

-- ---------------------------------------------------------------------------
create table if not exists public.cash_book_days (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  day date not null,
  opening_float numeric(12, 2) not null default 0 check (opening_float >= 0 and opening_float < 1e12),
  expected_cash numeric(12, 2) not null default 0 check (abs(expected_cash) < 1e12),
  counted_cash numeric(12, 2) not null default 0 check (counted_cash >= 0 and counted_cash < 1e12),
  variance numeric(12, 2) not null default 0,
  denominations jsonb not null default '{}'::jsonb check (jsonb_typeof(denominations) = 'object'),
  notes text check (notes is null or char_length(notes) <= 500),
  locked_at timestamptz,
  locked_by uuid references auth.users (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cash_book_days_store_day_key unique (store_id, day),
  constraint cash_book_days_variance_consistent check (abs(variance - (counted_cash - expected_cash)) < 0.011)
);
create index if not exists cash_book_days_store_day_idx on public.cash_book_days (store_id, day desc);

create table if not exists public.post_dated_cheques (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  direction text not null check (direction in ('received', 'issued')),
  party_type text not null default 'other' check (party_type in ('customer', 'supplier', 'other')),
  party_id bigint,
  party_name text not null check (char_length(party_name) between 1 and 160),
  cheque_no text not null check (char_length(cheque_no) between 1 and 40),
  bank text check (bank is null or char_length(bank) <= 80),
  amount numeric(12, 2) not null check (amount > 0 and amount < 1e12),
  cheque_date date not null,
  status text not null default 'pending' check (status in ('pending', 'deposited', 'cleared', 'bounced', 'cancelled')),
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists post_dated_cheques_store_date_idx on public.post_dated_cheques (store_id, cheque_date);
create index if not exists post_dated_cheques_store_status_idx on public.post_dated_cheques (store_id, status);

-- Optional credit period a supplier gives us (days after the bill), used by the payables page.
alter table public.suppliers add column if not exists credit_days integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'suppliers_credit_days_range') then
    alter table public.suppliers add constraint suppliers_credit_days_range check (credit_days is null or (credit_days between 0 and 365));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- A locked cash-book day is frozen: its figures cannot change, and only an owner can unlock it.
-- (auth.uid() is null for direct SQL / service-role maintenance, which is left alone.)
create or replace function private.guard_cash_book_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and old.locked_at is not null then
    if new.locked_at is null then
      if (select auth.uid()) is not null and (select private."current_role"()) is distinct from 'owner'::public.user_role then
        raise exception 'only the owner can unlock a cash book day';
      end if;
    elsif (new.store_id, new.day, new.opening_float, new.expected_cash, new.counted_cash, new.variance, new.denominations, new.notes)
          is distinct from (old.store_id, old.day, old.opening_float, old.expected_cash, old.counted_cash, old.variance, old.denominations, old.notes) then
      raise exception 'this cash book day is locked';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_cash_book_lock() from public, anon;

drop trigger if exists cash_book_days_lock_guard on public.cash_book_days;
create trigger cash_book_days_lock_guard
  before update on public.cash_book_days
  for each row execute function private.guard_cash_book_lock();

create or replace function private.touch_updated_at_pdc()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.touch_updated_at_pdc() from public, anon;
drop trigger if exists post_dated_cheques_touch on public.post_dated_cheques;
create trigger post_dated_cheques_touch
  before update on public.post_dated_cheques
  for each row execute function private.touch_updated_at_pdc();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['cash_book_days', 'post_dated_cheques'] loop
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
        and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
      )$p$, t || '_insert', t);

    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      $p$create policy %I on public.%I for update to authenticated
        using (store_id = (select private.current_store_id())
               and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role))
        with check (store_id = (select private.current_store_id()))$p$, t || '_update', t);
  end loop;

  -- Cheques may be deleted; cash book days only while unlocked.
  drop policy if exists post_dated_cheques_delete on public.post_dated_cheques;
  create policy post_dated_cheques_delete on public.post_dated_cheques for delete to authenticated
    using (store_id = (select private.current_store_id())
           and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role));

  drop policy if exists cash_book_days_delete on public.cash_book_days;
  create policy cash_book_days_delete on public.cash_book_days for delete to authenticated
    using (store_id = (select private.current_store_id()) and locked_at is null
           and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role));

  grant select, insert, update, delete on public.cash_book_days, public.post_dated_cheques to authenticated;
  revoke all on public.cash_book_days, public.post_dated_cheques from anon;
end $$;
