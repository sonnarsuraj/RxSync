-- Fixes from the 2026-10-01 code review of 20261001173334.

-- ---------------------------------------------------------------------------
-- 1. Expiry only applies to paid (Pro) stores
-- ---------------------------------------------------------------------------
-- A store switched Pro -> Free kept its old paid_until and was then locked
-- out as past-due, though Free never expires. Scope the rule to plan='pro'
-- (mirrored in getAccountAccessBlock / getSubscriptionDisplay).
create or replace function private.store_in_good_standing(p_store_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.subscription_status in ('trial', 'active')
    and s.is_active
    and (
      s.subscription_status <> 'trial'
      or s.trial_ends_at is null
      or s.trial_ends_at >= now()
    )
    and (
      s.subscription_status <> 'active'
      or s.plan <> 'pro'
      or s.paid_until is null
      or s.paid_until + 7 >= current_date
    )
  from public.stores s
  where s.id = p_store_id;
$$;

-- ---------------------------------------------------------------------------
-- 2. Reopen restores the status the store had before closing
-- ---------------------------------------------------------------------------
-- Reopen used to force 'active', turning a closed trial into unlimited access.
alter table public.stores add column if not exists status_before_close text;

create or replace function private.enforce_store_update_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plan is distinct from old.plan
     or new.subscription_status is distinct from old.subscription_status
     or new.is_active is distinct from old.is_active
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.paid_until is distinct from old.paid_until
     or new.closed_at is distinct from old.closed_at
     or new.close_reason is distinct from old.close_reason
     or new.status_before_close is distinct from old.status_before_close
  then
    if current_user <> 'service_role' and not (select private.is_platform_admin()) then
      raise exception 'insufficient privileges to change plan, subscription_status, is_active, trial_ends_at, paid_until or closure';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.admin_close_store(p_store_id bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required';
  end if;
  update public.stores
  set status_before_close = case when closed_at is null then subscription_status else status_before_close end,
      closed_at = now(),
      close_reason = trim(p_reason),
      is_active = false,
      subscription_status = 'suspended'
  where id = p_store_id;
  if not found then
    raise exception 'store % not found', p_store_id;
  end if;
  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), p_store_id, 'admin.store_closed', p_store_id::text, jsonb_build_object('reason', trim(p_reason)));
end;
$$;

create or replace function public.admin_reopen_store(p_store_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  update public.stores
  set subscription_status = coalesce(status_before_close, 'active'),
      status_before_close = null,
      closed_at = null,
      close_reason = null,
      is_active = true
  where id = p_store_id;
  if not found then
    raise exception 'store % not found', p_store_id;
  end if;
  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), p_store_id, 'admin.store_reopened', p_store_id::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Recording a payment un-closes the store
-- ---------------------------------------------------------------------------
-- A closed store that paid again kept closed_at, so it still showed
-- "Delete permanently" and admin_delete_store would wipe a paying customer.
create or replace function public.record_subscription_payment(
  p_store_id bigint,
  p_amount numeric,
  p_method text,
  p_paid_on date,
  p_period_start date,
  p_period_end date,
  p_reference text default null,
  p_note text default null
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
                       'period_start', p_period_start, 'period_end', p_period_end)
  );

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Voiding the last payment must not grant unlimited Pro
-- ---------------------------------------------------------------------------
-- With no valid payment left, max(period_end) is NULL, and NULL means "never
-- expires". Instead the paid period ends today: the store sees the overdue
-- banner, gets the normal 7-day grace, and shows up in the admin's renewals
-- list to be chased or switched to Free.
create or replace function public.void_subscription_payment(
  p_payment_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay record;
  v_new_until date;
begin
  perform private.require_platform_admin();

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required';
  end if;

  select * into v_pay from public.subscription_payments where id = p_payment_id for update;
  if v_pay.id is null then
    raise exception 'payment % not found', p_payment_id;
  end if;
  if v_pay.voided_at is not null then
    raise exception 'payment already voided';
  end if;

  update public.subscription_payments
  set voided_at = now(), void_reason = trim(p_reason)
  where id = p_payment_id;

  if v_pay.store_id is not null then
    select max(period_end) into v_new_until
    from public.subscription_payments
    where store_id = v_pay.store_id and voided_at is null;

    update public.stores
    set paid_until = coalesce(v_new_until, current_date)
    where id = v_pay.store_id;
  end if;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_pay.store_id, 'admin.subscription_payment_voided', p_payment_id::text,
    jsonb_build_object('receipt', v_pay.receipt_number, 'amount', v_pay.amount, 'reason', trim(p_reason))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Test-store detection can't be triggered by the owner
-- ---------------------------------------------------------------------------
-- The 'zz-' name rule is dropped: an owner can rename their own store, so a
-- real pharmacy could end up listed as test data and skip the 30-day
-- deletion window. Only "every login is on @example.com" remains — a domain
-- no real user can verify an address on.
create or replace function private.is_test_store(p_store_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (select 1 from public.profiles where store_id = p_store_id)
    and not exists (
      select 1 from public.profiles p
      join auth.users u on u.id = p.id
      where p.store_id = p_store_id and u.email not ilike '%@example.com'
    );
$$;
