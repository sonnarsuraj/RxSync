-- Renewal reminders (to store owners), the admin daily digest (churn alerts),
-- and support notes for the admin store detail page.
--
-- Both emails ride the scheduler set up in 20261001201517: a pg_cron job calls
-- /api/cron/daily-ops at 10:00 and 13:00 IST. The second call is a retry —
-- everything below is exactly-once, so it only sends what the first missed.

-- ---------------------------------------------------------------------------
-- 1. Switches
-- ---------------------------------------------------------------------------
alter table public.email_platform_settings
  add column if not exists renewal_reminders_enabled boolean not null default true,
  add column if not exists admin_digest_enabled boolean not null default true;

-- Admin "snooze": e.g. the owner promised to pay on Friday, so stop nudging.
alter table public.store_email_settings
  add column if not exists reminders_snoozed_until date;

-- ---------------------------------------------------------------------------
-- 2. One row per reminder actually sent. The period_end in the key means a
-- renewal (paid_until moves) or a trial extension starts a fresh cycle.
-- ---------------------------------------------------------------------------
create table if not exists public.renewal_reminders (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  stage text not null,
  period_end date not null,
  email_log_id bigint references public.email_send_log (id) on delete set null,
  sent_at timestamptz not null default now(),
  constraint renewal_reminders_stage check (stage in (
    'trial_3d', 'trial_1d', 'trial_ended',
    'due_soon', 'due_today', 'grace', 'final_warning', 'lapsed'
  )),
  constraint renewal_reminders_once unique (store_id, stage, period_end)
);
create index if not exists renewal_reminders_store_idx on public.renewal_reminders (store_id, sent_at desc);

alter table public.renewal_reminders enable row level security;
drop policy if exists renewal_reminders_admin_select on public.renewal_reminders;
create policy renewal_reminders_admin_select on public.renewal_reminders
  for select to authenticated
  using ((select private.is_platform_admin()));

-- One digest per day; the row is the claim.
create table if not exists public.admin_digest_runs (
  digest_date date primary key,
  email_log_id bigint references public.email_send_log (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.admin_digest_runs enable row level security;
drop policy if exists admin_digest_runs_admin_select on public.admin_digest_runs;
create policy admin_digest_runs_admin_select on public.admin_digest_runs
  for select to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- 3. Support notes (admin only, never visible to the store)
-- ---------------------------------------------------------------------------
create table if not exists public.admin_store_notes (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  body text not null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint admin_store_notes_body check (length(btrim(body)) between 1 and 2000)
);
create index if not exists admin_store_notes_store_idx on public.admin_store_notes (store_id, created_at desc);

alter table public.admin_store_notes enable row level security;
drop policy if exists admin_store_notes_admin_all on public.admin_store_notes;
create policy admin_store_notes_admin_all on public.admin_store_notes
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- 4. Store activity, callable by the admin UI *and* the service-role digest.
-- The body moves to private.store_activity(); admin_store_activity() keeps its
-- exact signature and admin check, so /admin/health is unchanged.
-- ---------------------------------------------------------------------------
create or replace function private.store_activity()
returns table (
  store_id bigint,
  last_sale_at timestamptz,
  sales_7d bigint,
  sales_prev_7d bigint,
  sales_total bigint,
  medicines_count bigint,
  stocked_medicines bigint,
  customers_count bigint,
  open_tickets bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id,
    (select max(x.sale_date) from public.sales x where x.store_id = s.id and x.status = 'completed'),
    (select count(*) from public.sales x where x.store_id = s.id and x.status = 'completed' and x.sale_date >= now() - interval '7 days'),
    (select count(*) from public.sales x where x.store_id = s.id and x.status = 'completed' and x.sale_date >= now() - interval '14 days' and x.sale_date < now() - interval '7 days'),
    (select count(*) from public.sales x where x.store_id = s.id and x.status = 'completed'),
    (select count(*) from public.medicines x where x.store_id = s.id and x.is_active),
    (select count(distinct b.medicine_id) from public.medicine_batches b where b.store_id = s.id and b.quantity_on_hand > 0),
    (select count(*) from public.customers x where x.store_id = s.id),
    (select count(*) from public.feedback x where x.store_id = s.id and x.status <> 'resolved')
  from public.stores s;
$$;

create or replace function public.admin_store_activity()
returns table (
  store_id bigint,
  last_sale_at timestamptz,
  sales_7d bigint,
  sales_prev_7d bigint,
  sales_total bigint,
  medicines_count bigint,
  stocked_medicines bigint,
  customers_count bigint,
  open_tickets bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select * from private.store_activity();
end;
$$;

-- Service-role twin for the digest (no user session, so no admin check;
-- execute is granted to service_role only, below).
create or replace function public.ops_store_activity()
returns table (
  store_id bigint,
  last_sale_at timestamptz,
  sales_7d bigint,
  sales_prev_7d bigint,
  sales_total bigint,
  medicines_count bigint,
  stocked_medicines bigint,
  customers_count bigint,
  open_tickets bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.store_activity();
$$;

-- Platform sales for one IST day, per store (digest "yesterday" block).
create or replace function public.ops_sales_by_store(p_from timestamptz, p_to timestamptz)
returns table (store_id bigint, bills bigint, total numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select store_id, count(*), coalesce(sum(total), 0)
  from public.sales
  where status = 'completed' and sale_date >= p_from and sale_date < p_to
  group by store_id;
$$;

-- ---------------------------------------------------------------------------
-- 5. Admin RPCs
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_email_automation(p_renewals boolean, p_digest boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.email_platform_settings
  set renewal_reminders_enabled = p_renewals, admin_digest_enabled = p_digest, updated_at = now()
  where id = 1;
  insert into public.audit_logs (actor_id, action, details)
  values ((select auth.uid()), 'admin.email_automation_updated',
          jsonb_build_object('renewal_reminders', p_renewals, 'admin_digest', p_digest));
end;
$$;

create or replace function public.admin_snooze_reminders(p_store_id bigint, p_until date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_until is not null and (p_until < current_date or p_until > current_date + 60) then
    raise exception 'snooze must end within 60 days';
  end if;
  insert into public.store_email_settings (store_id, reminders_snoozed_until, updated_at)
  values (p_store_id, p_until, now())
  on conflict (store_id) do update set reminders_snoozed_until = excluded.reminders_snoozed_until, updated_at = now();
  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), p_store_id, 'admin.renewal_reminders_snoozed', p_store_id::text,
          jsonb_build_object('until', p_until));
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Scheduler: generic caller + the daily ops job (10:00 and 13:00 IST)
-- ---------------------------------------------------------------------------
create or replace function private.call_app(p_path text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_request_id bigint;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'rxsync_app_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'rxsync_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  select net.http_post(
    url := v_url || p_path,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 55000
  ) into v_request_id;
  return v_request_id;
end;
$$;
revoke all on function private.call_app(text) from public, anon, authenticated;

select cron.schedule('rxsync-daily-ops', '30 4,7 * * *', $$select private.call_app('/api/cron/daily-ops')$$);

-- ---------------------------------------------------------------------------
-- 7. Grants
-- ---------------------------------------------------------------------------
revoke all on function public.ops_store_activity() from public, anon, authenticated;
revoke all on function public.ops_sales_by_store(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.ops_store_activity() to service_role;
grant execute on function public.ops_sales_by_store(timestamptz, timestamptz) to service_role;

revoke all on function public.admin_set_email_automation(boolean, boolean) from public, anon;
revoke all on function public.admin_snooze_reminders(bigint, date) from public, anon;
grant execute on function public.admin_set_email_automation(boolean, boolean) to authenticated;
grant execute on function public.admin_snooze_reminders(bigint, date) to authenticated;
