-- Daily sales summary emails + admin Email Management.
--
-- How sending works:
--   pg_cron (every 15 min) -> private.dispatch_daily_summary() -> pg_net POST
--   -> Next.js route /api/cron/daily-summary (Bearer CRON_SECRET) -> Gmail SMTP.
-- Vercel Hobby only allows one cron per day, and every store can have its own
-- send time, so the 15-minute tick lives in Postgres. The dispatcher only makes
-- the HTTP call when daily_summary_due() returns at least one store, so idle
-- ticks never wake the app. The app URL + secret live in Vault (set from
-- /admin/emails -> "Connect scheduler"), never in this file.
--
-- Which day a send covers: a send time from 12:00 onward reports that same day
-- (default 23:00 = "today's sales"); a time before 12:00 reports the whole of
-- the previous day (for late-night stores that want it next morning).
--
-- Exactly-once: daily_summary_runs has one row per (store, report_date).
-- claim_daily_summary() wins the row atomically, so the pg_cron tick and the
-- Vercel backup cron can never both send. A missed slot is only caught up for
-- 3 hours, so an outage or a fresh deploy never sends stale reports.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. Per-store settings (no row = all defaults)
-- ---------------------------------------------------------------------------
create table if not exists public.store_email_settings (
  store_id bigint primary key references public.stores (id) on delete cascade,
  -- Owner-controlled
  daily_summary_enabled boolean not null default true,
  extra_recipients text[] not null default '{}',
  language text not null default 'en',
  -- Admin-controlled
  send_time time not null default '23:00',
  admin_paused boolean not null default false,
  admin_note text,
  updated_at timestamptz not null default now(),
  constraint store_email_settings_language check (language in ('en', 'hi', 'mr')),
  constraint store_email_settings_max_recipients check (cardinality(extra_recipients) <= 3),
  constraint store_email_settings_send_time_step check (
    extract(second from send_time) = 0 and (extract(minute from send_time))::int % 15 = 0
  )
);

alter table public.store_email_settings enable row level security;

-- Read: the store's own members and platform admins. No write policies:
-- every write goes through the RPCs below, which check the role themselves.
drop policy if exists store_email_settings_select on public.store_email_settings;
create policy store_email_settings_select on public.store_email_settings
  for select to authenticated
  using (store_id = (select private.current_store_id()) or (select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- 2. Platform-wide switches (single row)
-- ---------------------------------------------------------------------------
create table if not exists public.email_platform_settings (
  id smallint primary key default 1,
  daily_summary_enabled boolean not null default true,
  -- Gmail caps a mailbox at ~500 recipients/day. Daily summaries stop at
  -- (limit - reserve) so verification / reset codes always have room.
  gmail_daily_limit int not null default 500,
  reserve_for_codes int not null default 60,
  updated_at timestamptz not null default now(),
  constraint email_platform_settings_singleton check (id = 1)
);
insert into public.email_platform_settings (id) values (1) on conflict (id) do nothing;

alter table public.email_platform_settings enable row level security;
drop policy if exists email_platform_settings_admin_select on public.email_platform_settings;
create policy email_platform_settings_admin_select on public.email_platform_settings
  for select to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- 3. email_send_log grows from a counter into a full send log
-- ---------------------------------------------------------------------------
alter table public.email_send_log
  add column if not exists store_id bigint references public.stores (id) on delete set null,
  add column if not exists recipients text[],
  add column if not exists recipient_count int not null default 1,
  add column if not exists subject text,
  add column if not exists error text,
  add column if not exists report_date date,
  add column if not exists locale text,
  add column if not exists trigger text,
  -- Daily summaries store their data (not HTML) so the admin can preview and
  -- resend an exact copy. Code emails never store a payload (the code is a secret).
  add column if not exists payload jsonb;

create index if not exists email_send_log_store_created_idx on public.email_send_log (store_id, created_at desc);
create index if not exists email_send_log_kind_created_idx on public.email_send_log (kind, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. One row per store per report day: the exactly-once guard
-- ---------------------------------------------------------------------------
create table if not exists public.daily_summary_runs (
  id bigint generated always as identity primary key,
  store_id bigint not null references public.stores (id) on delete cascade,
  report_date date not null,
  status text not null,
  attempts int not null default 1,
  sales_count int,
  sales_total numeric(14, 2),
  email_log_id bigint references public.email_send_log (id) on delete set null,
  error text,
  claimed_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint daily_summary_runs_status check (status in ('sending', 'sent', 'failed', 'skipped_no_sales')),
  constraint daily_summary_runs_store_day_key unique (store_id, report_date)
);
create index if not exists daily_summary_runs_report_date_idx on public.daily_summary_runs (report_date desc);

alter table public.daily_summary_runs enable row level security;
drop policy if exists daily_summary_runs_admin_select on public.daily_summary_runs;
create policy daily_summary_runs_admin_select on public.daily_summary_runs
  for select to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- 5. Which stores are due right now (service role only)
-- ---------------------------------------------------------------------------
create or replace function public.daily_summary_due(
  p_now timestamptz default now(),
  p_window interval default interval '3 hours'
)
returns table (
  store_id bigint,
  store_name text,
  report_date date,
  period_start timestamptz,
  period_end timestamptz,
  language text,
  extra_recipients text[],
  send_time time
)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select
      s.id,
      s.name,
      coalesce(es.send_time, time '23:00') as send_time,
      coalesce(es.language, 'en') as language,
      coalesce(es.extra_recipients, '{}'::text[]) as extra_recipients,
      (p_now at time zone 'Asia/Kolkata') as now_ist
    from public.stores s
    left join public.store_email_settings es on es.store_id = s.id
    where coalesce(es.daily_summary_enabled, true)
      and not coalesce(es.admin_paused, false)
      and private.store_in_good_standing(s.id)
      and not private.is_test_store(s.id)
      and coalesce((select p.daily_summary_enabled from public.email_platform_settings p where p.id = 1), true)
  ),
  slots as (
    select
      b.*,
      case
        when (b.now_ist::date + b.send_time) <= b.now_ist then b.now_ist::date + b.send_time
        else (b.now_ist::date - 1) + b.send_time
      end as slot_ist
    from base b
  ),
  dated as (
    select
      sl.*,
      case when sl.send_time >= time '12:00' then sl.slot_ist::date else sl.slot_ist::date - 1 end as rdate
    from slots sl
    where sl.now_ist - sl.slot_ist < p_window
  )
  select
    d.id,
    d.name,
    d.rdate,
    (d.rdate::timestamp at time zone 'Asia/Kolkata'),
    least(p_now, ((d.rdate + 1)::timestamp at time zone 'Asia/Kolkata')),
    d.language,
    d.extra_recipients,
    d.send_time
  from dated d
  where not exists (
    select 1
    from public.daily_summary_runs r
    where r.store_id = d.id
      and r.report_date = d.rdate
      and (
        r.status in ('sent', 'skipped_no_sales')
        or (r.status = 'sending' and r.claimed_at > p_now - interval '10 minutes')
        or (r.status = 'failed' and r.attempts >= 3)
      )
  )
  order by d.id;
$$;

-- Atomically take ownership of a (store, day). A failed run gets up to 3
-- tries; a 'sending' row older than 10 minutes is treated as a crashed run.
create or replace function public.claim_daily_summary(p_store_id bigint, p_report_date date)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.daily_summary_runs as r (store_id, report_date, status)
  values (p_store_id, p_report_date, 'sending')
  on conflict (store_id, report_date) do update
    set status = 'sending',
        attempts = r.attempts + 1,
        claimed_at = now(),
        finished_at = null,
        error = null
    where (r.status = 'failed' and r.attempts < 3)
       or (r.status = 'sending' and r.claimed_at < now() - interval '10 minutes')
  returning r.id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. The numbers in the email (service role only)
-- Profit matches the Gross Profit report exactly: line taxable value minus
-- (paid + free units) x batch purchase_price, with the pre-2026-07-16
-- GST-exclusive era handled the same way computeLineGst does.
-- ---------------------------------------------------------------------------
create or replace function public.daily_summary_data(p_store_id bigint, p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cutover constant timestamptz := timestamptz '2026-07-16 00:00:00+00';
  v_sales jsonb;
  v_items jsonb;
  v_modes jsonb;
  v_top jsonb;
  v_team jsonb;
  v_peak jsonb;
  v_biggest jsonb;
  v_customers jsonb;
  v_prev_day jsonb;
  v_prev_week jsonb;
  v_month jsonb;
  v_collected numeric;
  v_returns jsonb;
  v_cancelled jsonb;
  v_expenses numeric;
  v_low jsonb;
  v_expiring jsonb;
  v_expired_count int;
  v_month_start timestamptz := date_trunc('month', p_from at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
begin
  -- Headline numbers
  select jsonb_build_object(
    'count', count(*),
    'total', coalesce(sum(total), 0),
    'paid', coalesce(sum(least(amount_paid, total)), 0),
    'udhaar', coalesce(sum(greatest(total - amount_paid, 0)), 0),
    'discount', coalesce(sum(discount_amount), 0),
    'gst', coalesce(sum(cgst_amount + sgst_amount), 0)
  )
  into v_sales
  from public.sales
  where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to;

  -- Line level: units, profit
  with li as (
    select
      si.quantity,
      coalesce(si.free_quantity, 0) as free_qty,
      case when sa.sale_date < v_cutover
        then si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100)
        else si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100) / (1 + coalesce(si.gst_percent, 0) / 100)
      end as taxable,
      (si.quantity + coalesce(si.free_quantity, 0)) * coalesce(mb.purchase_price, 0) as cost
    from public.sale_items si
    join public.sales sa on sa.id = si.sale_id
    left join public.medicine_batches mb on mb.id = si.batch_id
    where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
  )
  select jsonb_build_object(
    'units', coalesce(sum(quantity), 0),
    'free_units', coalesce(sum(free_qty), 0),
    'taxable', coalesce(sum(taxable), 0),
    'cost', coalesce(sum(cost), 0),
    'profit', coalesce(sum(taxable - cost), 0)
  )
  into v_items
  from li;

  -- Payment split (same rule as Daily Collection: a bill counts under its mode)
  select coalesce(jsonb_agg(jsonb_build_object('mode', mode, 'count', n, 'total', amt) order by amt desc), '[]'::jsonb)
  into v_modes
  from (
    select payment_mode::text as mode, count(*) as n, sum(total) as amt
    from public.sales
    where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to
    group by payment_mode
  ) m;

  -- Top 5 medicines by amount
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'free', free_qty, 'amount', amount) order by amount desc), '[]'::jsonb)
  into v_top
  from (
    select
      md.name,
      sum(si.quantity) as qty,
      sum(coalesce(si.free_quantity, 0)) as free_qty,
      sum(case when sa.sale_date < v_cutover
        then si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100) * (1 + coalesce(si.gst_percent, 0) / 100)
        else si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100)
      end) as amount
    from public.sale_items si
    join public.sales sa on sa.id = si.sale_id
    join public.medicines md on md.id = si.medicine_id
    where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
    group by md.id, md.name
    order by amount desc
    limit 5
  ) t;

  -- Who billed
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n, 'total', amt) order by amt desc), '[]'::jsonb)
  into v_team
  from (
    select coalesce(pr.full_name, 'Team member') as name, count(*) as n, sum(sa.total) as amt
    from public.sales sa
    left join public.profiles pr on pr.id = sa.user_id
    where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
    group by sa.user_id, pr.full_name
  ) tm;

  -- Busiest hour (IST)
  select jsonb_build_object('hour', h, 'count', n, 'total', amt)
  into v_peak
  from (
    select extract(hour from sale_date at time zone 'Asia/Kolkata')::int as h, count(*) as n, sum(total) as amt
    from public.sales
    where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to
    group by 1
    order by n desc, amt desc
    limit 1
  ) pk;

  -- Biggest bill
  select jsonb_build_object('number', sa.sale_number, 'total', sa.total, 'customer', c.name)
  into v_biggest
  from public.sales sa
  left join public.customers c on c.id = sa.customer_id
  where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
  order by sa.total desc
  limit 1;

  -- Customers
  select jsonb_build_object(
    'unique', (select count(distinct customer_id) from public.sales
               where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to and customer_id is not null),
    'walk_in', (select count(*) from public.sales
                where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to and customer_id is null),
    'new', (select count(*) from public.customers where store_id = p_store_id and created_at >= p_from and created_at < p_to)
  )
  into v_customers;

  -- Same window yesterday and same weekday last week, month to date
  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_prev_day
  from public.sales
  where store_id = p_store_id and status = 'completed'
    and sale_date >= p_from - interval '1 day' and sale_date < p_to - interval '1 day';

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_prev_week
  from public.sales
  where store_id = p_store_id and status = 'completed'
    and sale_date >= p_from - interval '7 days' and sale_date < p_to - interval '7 days';

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_month
  from public.sales
  where store_id = p_store_id and status = 'completed' and sale_date >= v_month_start and sale_date < p_to;

  -- Money in / out. Recovered udhaar = standalone payments, net of any payment
  -- reversal (an 'adjustment' linked by reversal_of) made in the same window.
  select coalesce(sum(-amount), 0)
  into v_collected
  from public.customer_credit_transactions
  where store_id = p_store_id
    and created_at >= p_from and created_at < p_to
    and (type = 'payment' or (type = 'adjustment' and reversal_of is not null));

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total_refund), 0))
  into v_returns
  from public.sale_returns
  where store_id = p_store_id and return_date >= p_from and return_date < p_to;

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_cancelled
  from public.sales
  where store_id = p_store_id and status = 'cancelled' and cancelled_at >= p_from and cancelled_at < p_to;

  select coalesce(sum(amount), 0)
  into v_expenses
  from public.expenses
  where store_id = p_store_id and expense_date >= p_from and expense_date < p_to;

  -- Needs attention: low stock, exactly the app's Low Stock report (v_low_stock),
  -- so the count in the email matches what the owner sees after clicking through.
  with low as (
    select name, total_quantity_on_hand as qty, reorder_level
    from public.v_low_stock
    where store_id = p_store_id
  )
  select jsonb_build_object(
    'count', (select count(*) from low),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'reorder', reorder_level) order by qty asc, name)
                       from (select * from low order by qty asc, name limit 5) l), '[]'::jsonb)
  )
  into v_low;

  -- Expiring within 30 days, still in stock
  with exp as (
    select md.name, mb.batch_no, mb.expiry_date, mb.quantity_on_hand
    from public.medicine_batches mb
    join public.medicines md on md.id = mb.medicine_id
    where mb.store_id = p_store_id
      and mb.quantity_on_hand > 0
      and mb.expiry_date >= (p_to at time zone 'Asia/Kolkata')::date
      and mb.expiry_date <= (p_to at time zone 'Asia/Kolkata')::date + 30
  )
  select jsonb_build_object(
    'count', (select count(*) from exp),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'batch', batch_no, 'expiry', expiry_date, 'qty', quantity_on_hand) order by expiry_date, name)
                       from (select * from exp order by expiry_date, name limit 5) e), '[]'::jsonb)
  )
  into v_expiring;

  select count(*)
  into v_expired_count
  from public.medicine_batches
  where store_id = p_store_id and quantity_on_hand > 0 and expiry_date < (p_to at time zone 'Asia/Kolkata')::date;

  return jsonb_build_object(
    'sales', v_sales,
    'items', v_items,
    'modes', v_modes,
    'top', v_top,
    'team', v_team,
    'peak', v_peak,
    'biggest', v_biggest,
    'customers', v_customers,
    'prev_day', v_prev_day,
    'prev_week', v_prev_week,
    'month', v_month,
    'collected', v_collected,
    'returns', v_returns,
    'cancelled', v_cancelled,
    'expenses', v_expenses,
    'low_stock', v_low,
    'expiring', v_expiring,
    'expired_count', v_expired_count
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Owner: update own store's email settings
-- ---------------------------------------------------------------------------
create or replace function public.update_my_email_settings(
  p_enabled boolean,
  p_extra_recipients text[],
  p_language text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id bigint;
  v_role text;
  v_clean text[];
begin
  select store_id, role::text into v_store_id, v_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_store_id is null or v_role <> 'owner' then
    raise exception 'only the store owner can change email reports' using errcode = '42501';
  end if;
  if p_language not in ('en', 'hi', 'mr') then
    raise exception 'unsupported language';
  end if;

  select coalesce(array_agg(distinct e), '{}')
  into v_clean
  from (
    select lower(btrim(x)) as e
    from unnest(coalesce(p_extra_recipients, '{}')) as x
    where btrim(x) <> ''
  ) s;

  if cardinality(v_clean) > 3 then
    raise exception 'at most 3 extra email addresses';
  end if;
  if exists (select 1 from unnest(v_clean) e where e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(e) > 254) then
    raise exception 'invalid email address';
  end if;

  insert into public.store_email_settings (store_id, daily_summary_enabled, extra_recipients, language, updated_at)
  values (v_store_id, p_enabled, v_clean, p_language, now())
  on conflict (store_id) do update
    set daily_summary_enabled = excluded.daily_summary_enabled,
        extra_recipients = excluded.extra_recipients,
        language = excluded.language,
        updated_at = now();

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), v_store_id, 'email_settings.updated', v_store_id::text,
          jsonb_build_object('enabled', p_enabled, 'recipients', cardinality(v_clean), 'language', p_language));
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Admin controls
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_store_email_settings(
  p_store_id bigint,
  p_send_time time,
  p_admin_paused boolean,
  p_admin_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from public.stores where id = p_store_id) then
    raise exception 'store not found';
  end if;

  insert into public.store_email_settings (store_id, send_time, admin_paused, admin_note, updated_at)
  values (p_store_id, p_send_time, p_admin_paused, nullif(btrim(p_admin_note), ''), now())
  on conflict (store_id) do update
    set send_time = excluded.send_time,
        admin_paused = excluded.admin_paused,
        admin_note = excluded.admin_note,
        updated_at = now();

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), p_store_id, 'admin.email_schedule_updated', p_store_id::text,
          jsonb_build_object('send_time', to_char(p_send_time, 'HH24:MI'), 'paused', p_admin_paused));
end;
$$;

create or replace function public.admin_set_daily_summary_enabled(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_platform_admin()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.email_platform_settings set daily_summary_enabled = p_enabled, updated_at = now() where id = 1;
  insert into public.audit_logs (actor_id, action, details)
  values ((select auth.uid()), 'admin.daily_summary_master_switch', jsonb_build_object('enabled', p_enabled));
end;
$$;

-- Stores the app URL + cron secret in Vault for the pg_cron dispatcher.
-- Called from a server action that reads them from the server's own env.
create or replace function public.admin_configure_email_scheduler(p_app_url text, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_app_url !~ '^https?://' or length(coalesce(p_secret, '')) < 16 then
    raise exception 'invalid scheduler configuration';
  end if;

  select id into v_id from vault.secrets where name = 'rxsync_app_url';
  if v_id is null then
    perform vault.create_secret(rtrim(p_app_url, '/'), 'rxsync_app_url');
  else
    perform vault.update_secret(v_id, rtrim(p_app_url, '/'));
  end if;

  v_id := null;
  select id into v_id from vault.secrets where name = 'rxsync_cron_secret';
  if v_id is null then
    perform vault.create_secret(p_secret, 'rxsync_cron_secret');
  else
    perform vault.update_secret(v_id, p_secret);
  end if;

  insert into public.audit_logs (actor_id, action, details)
  values ((select auth.uid()), 'admin.email_scheduler_configured', jsonb_build_object('app_url', rtrim(p_app_url, '/')));
end;
$$;

create or replace function public.admin_email_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_jobid bigint;
  v_active boolean;
  v_schedule text;
  v_last_status text;
  v_last_start timestamptz;
  v_last_message text;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select jobid, active, schedule into v_jobid, v_active, v_schedule
  from cron.job where jobname = 'rxsync-daily-summary';
  if v_jobid is not null then
    select status, start_time, return_message into v_last_status, v_last_start, v_last_message
    from cron.job_run_details where jobid = v_jobid order by start_time desc limit 1;
  end if;

  return jsonb_build_object(
    'scheduler_url', (select decrypted_secret from vault.decrypted_secrets where name = 'rxsync_app_url'),
    'scheduler_has_secret', exists (select 1 from vault.secrets where name = 'rxsync_cron_secret'),
    'cron_active', coalesce(v_active, false),
    'cron_schedule', v_schedule,
    'cron_last_status', v_last_status,
    'cron_last_run', v_last_start,
    'cron_last_message', v_last_message,
    'settings', (select to_jsonb(p) from public.email_platform_settings p where p.id = 1),
    'recipients_today', (select coalesce(sum(recipient_count), 0) from public.email_send_log where ok and created_at >= v_day_start),
    'sent_today', (select count(*) from public.email_send_log where ok and created_at >= v_day_start),
    'failed_today', (select count(*) from public.email_send_log where not ok and created_at >= v_day_start),
    'by_kind_today', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb)
                      from (select kind, count(*) as n from public.email_send_log where created_at >= v_day_start group by kind) k),
    'runs_today', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                   from (select status, count(*) as n from public.daily_summary_runs where report_date = v_today group by status) r),
    'due_now', (select count(*) from public.daily_summary_due(now()))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Dispatcher + schedules
-- ---------------------------------------------------------------------------
create or replace function private.dispatch_daily_summary()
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
  -- Nothing due = no HTTP call at all.
  if not exists (select 1 from public.daily_summary_due(now())) then
    return null;
  end if;

  select net.http_post(
    url := v_url || '/api/cron/daily-summary',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 55000
  ) into v_request_id;
  return v_request_id;
end;
$$;

select cron.schedule('rxsync-daily-summary', '*/15 * * * *', 'select private.dispatch_daily_summary()');

-- Housekeeping, daily at 03:00 IST: the send log keeps 120 days (payloads are
-- a few KB each), cron's own run history keeps 7.
select cron.schedule(
  'rxsync-email-housekeeping',
  '30 21 * * *',
  $$
    delete from public.email_send_log where created_at < now() - interval '120 days';
    delete from public.daily_summary_runs where report_date < current_date - 120;
    delete from cron.job_run_details where end_time < now() - interval '7 days';
  $$
);

-- ---------------------------------------------------------------------------
-- 10. Grants: service-role-only internals, everything else checks its own role
-- ---------------------------------------------------------------------------
revoke all on function public.daily_summary_due(timestamptz, interval) from public, anon, authenticated;
revoke all on function public.claim_daily_summary(bigint, date) from public, anon, authenticated;
revoke all on function public.daily_summary_data(bigint, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.dispatch_daily_summary() from public, anon, authenticated;
grant execute on function public.daily_summary_due(timestamptz, interval) to service_role;
grant execute on function public.claim_daily_summary(bigint, date) to service_role;
grant execute on function public.daily_summary_data(bigint, timestamptz, timestamptz) to service_role;

revoke all on function public.update_my_email_settings(boolean, text[], text) from public, anon;
revoke all on function public.admin_update_store_email_settings(bigint, time, boolean, text) from public, anon;
revoke all on function public.admin_set_daily_summary_enabled(boolean) from public, anon;
revoke all on function public.admin_configure_email_scheduler(text, text) from public, anon;
revoke all on function public.admin_email_overview() from public, anon;
grant execute on function public.update_my_email_settings(boolean, text[], text) to authenticated;
grant execute on function public.admin_update_store_email_settings(bigint, time, boolean, text) to authenticated;
grant execute on function public.admin_set_daily_summary_enabled(boolean) to authenticated;
grant execute on function public.admin_configure_email_scheduler(text, text) to authenticated;
grant execute on function public.admin_email_overview() to authenticated;
