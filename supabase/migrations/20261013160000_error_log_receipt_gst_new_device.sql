-- 1. Error log (replaces the removed Sentry) -------------------------------------------------
-- Written ONLY by the server with the service role (src/lib/error-log.ts); read and resolved
-- only by platform admins (/admin/errors). One open row per fingerprint, with a counter, so a
-- bug hit 500 times is one line saying "500 times", not 500 rows.
create table if not exists public.error_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  source text not null check (source in ('server', 'client', 'global')),
  message text not null,
  stack text,
  digest text,
  path text,
  store_id bigint references public.stores (id) on delete set null,
  user_id uuid,
  user_agent text,
  fingerprint text not null,
  occurrences int not null default 1,
  resolved_at timestamptz
);

create unique index if not exists error_logs_open_fingerprint_key
  on public.error_logs (fingerprint) where resolved_at is null;
create index if not exists error_logs_last_seen_idx on public.error_logs (last_seen_at desc);

alter table public.error_logs enable row level security;

drop policy if exists error_logs_admin_select on public.error_logs;
create policy error_logs_admin_select on public.error_logs
  for select to authenticated
  using ((select private.is_platform_admin()));

drop policy if exists error_logs_admin_update on public.error_logs;
create policy error_logs_admin_update on public.error_logs
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

-- 2. GST on subscription payments ---------------------------------------------------------------
-- gst_percent > 0 means the recorded amount INCLUDES that GST (taxable value = amount / (1 + rate)),
-- so the receipt can show the breakdown. 0 (every payment recorded before this) = no breakdown.
alter table public.subscription_payments
  add column if not exists gst_percent numeric(5, 2) not null default 0 check (gst_percent >= 0 and gst_percent <= 40);

drop function if exists public.record_subscription_payment(bigint, numeric, text, date, date, date, text, text, text);

create or replace function public.record_subscription_payment(
  p_store_id bigint,
  p_amount numeric,
  p_method text,
  p_paid_on date,
  p_period_start date,
  p_period_end date,
  p_reference text default null,
  p_note text default null,
  p_plan_term text default null,
  p_gst_percent numeric default 0
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store record;
  v_receipt text;
  v_id bigint;
begin
  perform private.require_platform_admin();

  if p_plan_term is not null and p_plan_term not in ('6m', '12m') then
    raise exception 'plan term must be 6m or 12m';
  end if;
  if p_gst_percent is null or p_gst_percent < 0 or p_gst_percent > 40 then
    raise exception 'gst percent out of range';
  end if;

  select id, name, paid_until into v_store from public.stores where id = p_store_id for update;
  if v_store.id is null then
    raise exception 'store % not found', p_store_id;
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_period_end < p_period_start then
    raise exception 'period end is before period start';
  end if;

  select 'SUB-' || to_char(p_paid_on, 'YYYYMM') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_receipt
  from public.subscription_payments
  where receipt_number like 'SUB-' || to_char(p_paid_on, 'YYYYMM') || '-%';

  insert into public.subscription_payments (
    store_id, store_name, receipt_number, amount, method, paid_on,
    period_start, period_end, reference, note, recorded_by, gst_percent
  ) values (
    p_store_id, v_store.name, v_receipt, round(p_amount, 2), p_method, p_paid_on,
    p_period_start, p_period_end, nullif(trim(p_reference), ''), nullif(trim(p_note), ''), (select auth.uid()),
    p_gst_percent
  ) returning id into v_id;

  update public.stores
  set paid_until = greatest(coalesce(paid_until, p_period_end), p_period_end),
      plan = 'pro',
      plan_term = coalesce(p_plan_term, plan_term),
      subscription_status = 'active',
      is_active = true,
      closed_at = null,
      close_reason = null,
      status_before_close = null
  where id = p_store_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), p_store_id, 'admin.subscription_payment_recorded', v_id::text,
    jsonb_build_object('receipt', v_receipt, 'amount', round(p_amount, 2), 'method', p_method,
                       'period_start', p_period_start, 'period_end', p_period_end,
                       'plan_term', p_plan_term, 'gst_percent', p_gst_percent)
  );

  return v_id;
end;
$$;

grant execute on function public.record_subscription_payment(bigint, numeric, text, date, date, date, text, text, text, numeric) to authenticated;

-- 3. claim_session: say when a session is brand new on a device this account hasn't used lately ------
-- Same rules as before (device caps, 5-minute staleness, takeover). The only addition is the
-- `new_device` flag on the final 'ok': true when this session id was never seen before AND the
-- account has other sessions on record AND none of them came from this same browser+OS label.
-- The app uses it to email the owner "a new device signed in". First-ever sign-in: false.
create or replace function public.claim_session(
  p_session_id uuid,
  p_device_class text,
  p_device_label text,
  p_force boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_stale constant interval := interval '5 minutes';
  v_role text;
  v_store bigint;
  v_restricted boolean := false;
  v_cap int;
  v_row public.user_sessions%rowtype;
  v_live int;
  v_victims uuid[];
  v_conflicts jsonb;
  v_is_new boolean := false;
  v_new_device boolean := false;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_device_class is null or p_device_class not in ('desktop', 'mobile') then
    p_device_class := 'desktop';
  end if;

  select p.role, p.store_id into v_role, v_store from public.profiles p where p.id = v_uid;

  if v_role is null or v_role = 'platform_admin' then
    return jsonb_build_object('status', 'ok');
  end if;

  if v_store is not null then
    select (s.subscription_status = 'active' and s.plan = 'pro' and s.plan_term = '6m')
    into v_restricted
    from public.stores s
    where s.id = v_store;
  end if;
  v_restricted := coalesce(v_restricted, false);

  if v_role <> 'owner' and v_restricted then
    return jsonb_build_object('status', 'staff_not_allowed');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select * into v_row from public.user_sessions where id = p_session_id and user_id = v_uid;
  if found then
    if v_row.revoked_at is not null then
      return jsonb_build_object('status', 'revoked');
    end if;
    if v_row.last_seen_at > now() - v_stale then
      update public.user_sessions set last_seen_at = now() where id = p_session_id;
      return jsonb_build_object('status', 'ok');
    end if;
  else
    v_is_new := true;
  end if;

  delete from public.user_sessions
  where user_id = v_uid
    and (last_seen_at < now() - interval '30 days' or revoked_at < now() - interval '2 days');

  if v_role = 'owner' then
    v_cap := case when p_device_class = 'desktop' then (case when v_restricted then 1 else 2 end) else 1 end;
  else
    v_cap := 1;
  end if;

  select count(*) into v_live
  from public.user_sessions
  where user_id = v_uid and revoked_at is null and id <> p_session_id
    and last_seen_at > now() - v_stale
    and (v_role <> 'owner' or device_class = p_device_class);

  if v_live >= v_cap then
    select array_agg(q.id),
           jsonb_agg(jsonb_build_object('device_class', q.device_class, 'label', q.device_label, 'last_seen_at', q.last_seen_at))
    into v_victims, v_conflicts
    from (
      select id, device_class, device_label, last_seen_at
      from public.user_sessions
      where user_id = v_uid and revoked_at is null and id <> p_session_id
        and last_seen_at > now() - v_stale
        and (v_role <> 'owner' or device_class = p_device_class)
      order by last_seen_at asc
      limit v_live - v_cap + 1
    ) q;

    if not p_force then
      return jsonb_build_object('status', 'conflict', 'limit', v_cap, 'device_class', p_device_class,
                                'sessions', coalesce(v_conflicts, '[]'::jsonb));
    end if;

    update public.user_sessions set revoked_at = now() where id = any (v_victims);
    delete from auth.sessions where id = any (v_victims);
  end if;

  if v_is_new then
    v_new_device :=
      exists (select 1 from public.user_sessions where user_id = v_uid and id <> p_session_id)
      and not exists (
        select 1 from public.user_sessions
        where user_id = v_uid and id <> p_session_id
          and device_class = p_device_class and device_label = coalesce(p_device_label, '')
      );
  end if;

  insert into public.user_sessions (id, user_id, store_id, device_class, device_label, last_seen_at)
  values (p_session_id, v_uid, v_store, p_device_class, coalesce(p_device_label, ''), now())
  on conflict (id) do update
    set last_seen_at = now(),
        device_class = excluded.device_class,
        device_label = excluded.device_label,
        revoked_at = null;

  return jsonb_build_object('status', 'ok', 'new_device', v_new_device);
end;
$$;
