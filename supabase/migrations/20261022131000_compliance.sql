-- Compliance pack: drug schedule flag on medicines + pharmacist duty log, licences, fridge temperature log, disposal register.
-- Additive only. Read for every member of the store; write for owner / pharmacist / accountant.

alter table public.medicines
  add column if not exists drug_schedule text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'medicines_drug_schedule_check') then
    alter table public.medicines
      add constraint medicines_drug_schedule_check check (drug_schedule is null or drug_schedule in ('H', 'H1', 'X', 'NDPS'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
create table if not exists public.pharmacist_duty_log (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  pharmacist_name text not null check (char_length(pharmacist_name) between 1 and 120),
  registration_no text not null check (char_length(registration_no) between 1 and 60),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint pharmacist_duty_log_range check (ended_at is null or ended_at >= started_at)
);
create index if not exists pharmacist_duty_log_store_started_idx on public.pharmacist_duty_log (store_id, started_at desc);

create table if not exists public.store_licences (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  licence_type text not null check (char_length(licence_type) between 1 and 120),
  number text not null check (char_length(number) between 1 and 80),
  issued_on date,
  expires_on date not null,
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists store_licences_store_expiry_idx on public.store_licences (store_id, expires_on);

create table if not exists public.fridge_temperature_log (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  recorded_at timestamptz not null default now(),
  temperature_c numeric(4, 1) not null check (temperature_c between -50 and 60),
  location text not null default 'Main fridge' check (char_length(location) between 1 and 80),
  recorded_by text check (recorded_by is null or char_length(recorded_by) <= 120),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fridge_temperature_log_store_recorded_idx on public.fridge_temperature_log (store_id, recorded_at desc);

create table if not exists public.disposal_register (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  disposed_on date not null default current_date,
  medicine_name text not null check (char_length(medicine_name) between 1 and 300),
  batch_no text check (batch_no is null or char_length(batch_no) <= 80),
  quantity numeric(12, 2) not null check (quantity > 0),
  reason text not null check (char_length(reason) between 1 and 200),
  method text check (method is null or char_length(method) <= 200),
  witness text check (witness is null or char_length(witness) <= 120),
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists disposal_register_store_date_idx on public.disposal_register (store_id, disposed_on desc);

-- ---------------------------------------------------------------------------
-- RLS (same shape for all four): everyone in the store reads; owner/pharmacist/accountant write.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['pharmacist_duty_log', 'store_licences', 'fridge_temperature_log', 'disposal_register'] loop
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
        and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role)
      )$p$, t || '_insert', t);

    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      $p$create policy %I on public.%I for update to authenticated
        using (store_id = (select private.current_store_id())
               and (select private."current_role"()) in ('owner'::public.user_role, 'pharmacist'::public.user_role, 'accountant'::public.user_role))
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
