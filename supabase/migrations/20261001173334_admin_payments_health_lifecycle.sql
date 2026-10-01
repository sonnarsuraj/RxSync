-- Admin panel batch (2026-10-01): real subscription payments + paid-until
-- expiry, store closure/deletion, feedback priority, targeted/scheduled
-- announcements, email send log, and admin-only usage/health aggregates.
-- Timestamp sorts after 20261001162417 (already applied live).

-- ---------------------------------------------------------------------------
-- 1. Stores: paid-until + closure
-- ---------------------------------------------------------------------------
-- paid_until NULL = no expiry (every existing store, Free plan, manually
-- granted Pro) so this column can't lock anyone out retroactively.
alter table public.stores
  add column if not exists paid_until date,
  add column if not exists closed_at timestamptz,
  add column if not exists close_reason text;

-- Owners may edit their store's cosmetic fields directly (RLS), so the new
-- billing/lifecycle columns must join the protected list — otherwise an
-- owner could push their own paid_until forward or clear closed_at.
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
  then
    if current_user <> 'service_role' and not (select private.is_platform_admin()) then
      raise exception 'insufficient privileges to change plan, subscription_status, is_active, trial_ends_at, paid_until or closure';
    end if;
  end if;
  return new;
end;
$$;

-- 7-day grace after paid_until before writes are blocked. Must match
-- PAYMENT_GRACE_DAYS / getAccountAccessBlock() in lib/auth/account-access.ts.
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
      or s.paid_until is null
      or s.paid_until + 7 >= current_date
    )
  from public.stores s
  where s.id = p_store_id;
$$;

-- ---------------------------------------------------------------------------
-- 2. Subscription payments (manual: UPI / bank / cash / cheque / gateway)
-- ---------------------------------------------------------------------------
-- store_id is ON DELETE SET NULL with a name snapshot: payment records are
-- the platform's own accounting and must outlive a deleted store.
create table if not exists public.subscription_payments (
  id bigint generated always as identity primary key,
  store_id bigint references public.stores (id) on delete set null,
  store_name text not null,
  receipt_number text not null unique,
  amount numeric(12, 2) not null check (amount > 0),
  method text not null check (method in ('upi', 'bank_transfer', 'cash', 'cheque', 'gateway', 'other')),
  paid_on date not null,
  period_start date not null,
  period_end date not null,
  reference text,
  note text,
  voided_at timestamptz,
  void_reason text,
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint subscription_payments_period_valid check (period_end >= period_start)
);

create index if not exists subscription_payments_store_id_idx on public.subscription_payments (store_id);
create index if not exists subscription_payments_paid_on_idx on public.subscription_payments (paid_on desc);

alter table public.subscription_payments enable row level security;

drop policy if exists subscription_payments_admin_all on public.subscription_payments;
create policy subscription_payments_admin_all on public.subscription_payments
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

-- Owners can see (never write) their own store's payment history/receipts.
drop policy if exists subscription_payments_owner_select on public.subscription_payments;
create policy subscription_payments_owner_select on public.subscription_payments
  for select to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.current_role()) = 'owner'
  );

create or replace function private.require_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select private.is_platform_admin()), false) then
    raise exception 'platform admin only';
  end if;
end;
$$;

-- Records a payment and extends access: paid_until only ever moves forward
-- (a back-dated payment can't shorten an existing paid period), the store
-- becomes Pro/active, and access is restored (is_active) — recording money
-- received is the admin's explicit "this store is paid up" action.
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

  -- Per-month sequence; the unique constraint backs it under a race (the
  -- loser's transaction errors instead of issuing a duplicate number).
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
      is_active = true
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

grant execute on function public.record_subscription_payment(bigint, numeric, text, date, date, date, text, text) to authenticated;

-- Voids a wrongly-entered payment (kept on record, never deleted) and
-- recomputes paid_until from the remaining valid payments. If none remain,
-- paid_until goes back to NULL only when it was set by payments at all.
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

    update public.stores set paid_until = v_new_until where id = v_pay.store_id;
  end if;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_pay.store_id, 'admin.subscription_payment_voided', p_payment_id::text,
    jsonb_build_object('receipt', v_pay.receipt_number, 'amount', v_pay.amount, 'reason', trim(p_reason))
  );
end;
$$;

grant execute on function public.void_subscription_payment(bigint, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Store closure + permanent deletion
-- ---------------------------------------------------------------------------
-- Closing = suspend + record when/why. Permanent deletion is only allowed
-- 30 days after closing (time to export data / change their mind), except
-- for obvious test stores (zz- name prefix, or every login on @example.com).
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
  set closed_at = now(), close_reason = trim(p_reason), is_active = false, subscription_status = 'suspended'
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
  set closed_at = null, close_reason = null, is_active = true, subscription_status = 'active'
  where id = p_store_id;
  if not found then
    raise exception 'store % not found', p_store_id;
  end if;
  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), p_store_id, 'admin.store_reopened', p_store_id::text, '{}'::jsonb);
end;
$$;

grant execute on function public.admin_close_store(bigint, text) to authenticated;
grant execute on function public.admin_reopen_store(bigint) to authenticated;

create or replace function private.is_test_store(p_store_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (select 1 from public.stores where id = p_store_id and name ilike 'zz-%')
    or (
      exists (select 1 from public.profiles where store_id = p_store_id)
      and not exists (
        select 1 from public.profiles p
        join auth.users u on u.id = p.id
        where p.store_id = p_store_id and u.email not ilike '%@example.com'
      )
    );
$$;

-- Deletes every row the store owns in FK-safe order (sales/purchases before
-- medicines, feedback before profiles — see brain.md's cleanup gotcha) and
-- returns the store's login user ids so the caller can remove the auth
-- users with the Admin API (not reachable from SQL here).
-- audit_logs and subscription_payments are kept (store_id set null).
create or replace function public.admin_delete_store(p_store_id bigint, p_confirm_name text)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store record;
  v_users uuid[];
begin
  perform private.require_platform_admin();

  select id, name, closed_at into v_store from public.stores where id = p_store_id for update;
  if v_store.id is null then
    raise exception 'store % not found', p_store_id;
  end if;

  if p_confirm_name is distinct from v_store.name then
    raise exception 'confirmation name does not match';
  end if;

  if not private.is_test_store(p_store_id)
     and (v_store.closed_at is null or v_store.closed_at > now() - interval '30 days') then
    raise exception 'store must be closed for 30 days before deletion';
  end if;

  select coalesce(array_agg(id), '{}') into v_users from public.profiles where store_id = p_store_id;

  delete from public.sale_returns where store_id = p_store_id;
  delete from public.purchase_returns where store_id = p_store_id;
  delete from public.sales where store_id = p_store_id;
  delete from public.purchases where store_id = p_store_id;
  delete from public.stock_adjustments where store_id = p_store_id;
  delete from public.customer_credit_transactions where store_id = p_store_id;
  delete from public.supplier_payable_transactions where store_id = p_store_id;
  delete from public.expenses where store_id = p_store_id;
  delete from public.feedback where store_id = p_store_id;
  delete from public.chat_conversations where store_id = p_store_id;
  delete from public.medicine_batches where store_id = p_store_id;
  delete from public.medicines where store_id = p_store_id;
  delete from public.customers where store_id = p_store_id;
  delete from public.suppliers where store_id = p_store_id;
  delete from public.profiles where store_id = p_store_id;
  delete from public.stores where id = p_store_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), null, 'admin.store_deleted', p_store_id::text,
    jsonb_build_object('store_name', v_store.name, 'users_removed', coalesce(array_length(v_users, 1), 0))
  );

  return v_users;
end;
$$;

grant execute on function public.admin_delete_store(bigint, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Feedback priority
-- ---------------------------------------------------------------------------
alter table public.feedback
  add column if not exists priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent'));

-- ---------------------------------------------------------------------------
-- 5. Targeted + scheduled announcements
-- ---------------------------------------------------------------------------
alter table public.platform_announcements
  add column if not exists audience text not null default 'all'
    check (audience in ('all', 'trial', 'pro', 'free', 'stores')),
  add column if not exists target_store_ids bigint[],
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz;

-- Store users only see announcements aimed at them and inside their window.
-- Platform admins keep their separate manage-all policy.
drop policy if exists "Authenticated users can view active announcements" on public.platform_announcements;
create policy "Authenticated users can view active announcements"
  on public.platform_announcements
  for select
  to authenticated
  using (
    is_active
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
    and (
      audience = 'all'
      or exists (
        select 1 from public.stores s
        where s.id = (select private.current_store_id())
          and (
            (audience = 'trial' and s.subscription_status = 'trial')
            or (audience = 'pro' and s.plan = 'pro' and s.subscription_status <> 'trial')
            or (audience = 'free' and s.plan <> 'pro' and s.subscription_status <> 'trial')
            or (audience = 'stores' and s.id = any(target_store_ids))
          )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Email send log (Gmail caps at ~500/day)
-- ---------------------------------------------------------------------------
create table if not exists public.email_send_log (
  id bigint generated always as identity primary key,
  kind text not null,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists email_send_log_created_at_idx on public.email_send_log (created_at desc);
alter table public.email_send_log enable row level security;
-- Written with the service-role key only; admins can read it.
drop policy if exists email_send_log_admin_select on public.email_send_log;
create policy email_send_log_admin_select on public.email_send_log
  for select to authenticated
  using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------
-- 7. Admin aggregates: platform usage + per-store health signals
-- ---------------------------------------------------------------------------
create or replace function public.admin_platform_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.require_platform_admin();

  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'emails_today', (select count(*) from public.email_send_log where ok and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'emails_failed_today', (select count(*) from public.email_send_log where not ok and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'tables', (
      select jsonb_agg(jsonb_build_object('name', relname, 'rows', n_live_tup, 'bytes', pg_total_relation_size(relid)) order by pg_total_relation_size(relid) desc)
      from pg_stat_user_tables where schemaname = 'public'
    ),
    'stores', (
      select jsonb_agg(row_to_json(t) order by t.rows desc)
      from (
        select s.id, s.name,
          (select count(*) from public.sales x where x.store_id = s.id)
          + (select count(*) from public.medicines x where x.store_id = s.id)
          + (select count(*) from public.medicine_batches x where x.store_id = s.id)
          + (select count(*) from public.customer_credit_transactions x where x.store_id = s.id)
          + (select count(*) from public.purchases x where x.store_id = s.id)
          + (select count(*) from public.chat_conversations x where x.store_id = s.id) as rows
        from public.stores s
      ) t
    )
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.admin_platform_usage() to authenticated;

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
  return query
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
end;
$$;

grant execute on function public.admin_store_activity() to authenticated;
