-- 6-month / 12-month packages and per-account device limits.
--
-- Both packages include every feature. They differ in two ways only:
--   * Devices: the OWNER login may be signed in on 1 computer + 1 phone/tablet at
--     once (6-month) or 2 computers + 1 phone/tablet (12-month, trial, manual
--     grants and every store that predates packages). Every other login (staff,
--     pharmacist, accountant) gets exactly ONE session on any device.
--   * Staff logins: a store on the 6-month package cannot have non-owner logins.
--
-- Only a store that is 'active' + plan 'pro' + plan_term '6m' is restricted;
-- plan_term NULL means "no explicit package" and keeps full access, so nobody who
-- already had more gets something taken away. Mirrors src/lib/plans.ts.

-- ---------------------------------------------------------------------------
-- 1. stores.plan_term (admin-only, like plan / paid_until)
-- ---------------------------------------------------------------------------
alter table public.stores
  add column if not exists plan_term text check (plan_term in ('6m', '12m'));

create or replace function private.enforce_store_update_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plan is distinct from old.plan
     or new.plan_term is distinct from old.plan_term
     or new.subscription_status is distinct from old.subscription_status
     or new.is_active is distinct from old.is_active
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.paid_until is distinct from old.paid_until
     or new.closed_at is distinct from old.closed_at
     or new.close_reason is distinct from old.close_reason
     or new.status_before_close is distinct from old.status_before_close
  then
    if current_user <> 'service_role' and not (select private.is_platform_admin()) then
      raise exception 'insufficient privileges to change plan, plan_term, subscription_status, is_active, trial_ends_at, paid_until or closure';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Recording a payment can set the package
-- ---------------------------------------------------------------------------
-- New optional p_plan_term. NULL leaves the store's package untouched (e.g. a
-- custom-length payment), so existing callers keep working.
drop function if exists public.record_subscription_payment(bigint, numeric, text, date, date, date, text, text);

create or replace function public.record_subscription_payment(
  p_store_id bigint,
  p_amount numeric,
  p_method text,
  p_paid_on date,
  p_period_start date,
  p_period_end date,
  p_reference text default null,
  p_note text default null,
  p_plan_term text default null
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
    period_start, period_end, reference, note, recorded_by
  ) values (
    p_store_id, v_store.name, v_receipt, round(p_amount, 2), p_method, p_paid_on,
    p_period_start, p_period_end, nullif(trim(p_reference), ''), nullif(trim(p_note), ''), (select auth.uid())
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
                       'plan_term', p_plan_term)
  );

  return v_id;
end;
$$;

grant execute on function public.record_subscription_payment(bigint, numeric, text, date, date, date, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Device sessions
-- ---------------------------------------------------------------------------
-- One row per signed-in browser, keyed by the Supabase auth session id (the
-- `session_id` claim in the JWT). Written only through the functions below.
create table if not exists public.user_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  store_id bigint references public.stores (id) on delete cascade,
  device_class text not null check (device_class in ('desktop', 'mobile')),
  device_label text not null default '',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists user_sessions_user_live_idx
  on public.user_sessions (user_id) where revoked_at is null;

alter table public.user_sessions enable row level security;

create policy user_sessions_select_own on public.user_sessions
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Registers / refreshes the caller's session and enforces the device limits.
--   status 'ok'               - allowed (session recorded / heartbeat updated)
--   status 'conflict'         - over the limit; `sessions` lists what p_force would end
--   status 'revoked'          - this session was ended from another device
--   status 'staff_not_allowed'- non-owner login on a store whose package has no staff logins
-- A session that has not been seen for 5 minutes is treated as gone (closed tab,
-- dead battery), so it never blocks a new sign-in for long and "end the other
-- session" is only needed when the other device is really still in use.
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
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_device_class is null or p_device_class not in ('desktop', 'mobile') then
    p_device_class := 'desktop';
  end if;

  select p.role, p.store_id into v_role, v_store from public.profiles p where p.id = v_uid;

  -- Platform admins (support/impersonation) and users without a profile yet
  -- (mid-onboarding) are never limited.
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

  -- Serialise concurrent sign-ins of the same account so two devices can't both
  -- see a free slot.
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
    -- Known but stale (device slept): fall through and re-check the limit.
  end if;

  delete from public.user_sessions
  where user_id = v_uid
    and (last_seen_at < now() - interval '30 days' or revoked_at < now() - interval '2 days');

  -- Owner: per device type (1 desktop + 1 mobile, or 2 desktop + 1 mobile).
  -- Everyone else: one session in total, any device.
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
    -- Drop the Supabase sessions too so those devices can't refresh their login.
    delete from auth.sessions where id = any (v_victims);
  end if;

  insert into public.user_sessions (id, user_id, store_id, device_class, device_label, last_seen_at)
  values (p_session_id, v_uid, v_store, p_device_class, coalesce(p_device_label, ''), now())
  on conflict (id) do update
    set last_seen_at = now(),
        device_class = excluded.device_class,
        device_label = excluded.device_label,
        revoked_at = null;

  return jsonb_build_object('status', 'ok');
end;
$$;

-- Ends one of the caller's own sessions. p_remove_auth = true also deletes the
-- Supabase session (used when signing a DIFFERENT device out); a normal sign-out of
-- the current device passes false because the client signs itself out.
create or replace function public.revoke_my_session(
  p_session_id uuid,
  p_remove_auth boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  update public.user_sessions
  set revoked_at = coalesce(revoked_at, now())
  where id = p_session_id and user_id = v_uid;

  if p_remove_auth then
    delete from auth.sessions where id = p_session_id and user_id = v_uid;
  end if;
end;
$$;

revoke all on function public.claim_session(uuid, text, text, boolean) from public, anon;
revoke all on function public.revoke_my_session(uuid, boolean) from public, anon;
grant execute on function public.claim_session(uuid, text, text, boolean) to authenticated;
grant execute on function public.revoke_my_session(uuid, boolean) to authenticated;
