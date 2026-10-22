-- Owner tools: monthly sales targets. Additive only.
-- Everyone in the store can read the target; only owner / accountant can set it.

create table if not exists public.store_targets (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade default private.current_store_id(),
  -- First day of the Indian calendar month the target is for.
  month date not null check (extract(day from month) = 1),
  target_amount numeric(12, 2) not null check (target_amount > 0),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, month)
);
create index if not exists store_targets_store_month_idx on public.store_targets (store_id, month desc);

alter table public.store_targets enable row level security;

drop policy if exists store_targets_select on public.store_targets;
create policy store_targets_select on public.store_targets
  for select to authenticated
  using (store_id = (select private.current_store_id()));

drop policy if exists store_targets_insert on public.store_targets;
create policy store_targets_insert on public.store_targets
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and (created_by is null or created_by = (select auth.uid()))
    and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
  );

drop policy if exists store_targets_update on public.store_targets;
create policy store_targets_update on public.store_targets
  for update to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
  )
  with check (store_id = (select private.current_store_id()));

drop policy if exists store_targets_delete on public.store_targets;
create policy store_targets_delete on public.store_targets
  for delete to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private."current_role"()) in ('owner'::public.user_role, 'accountant'::public.user_role)
  );

grant select, insert, update, delete on public.store_targets to authenticated;
revoke all on public.store_targets from anon;
