-- Razorpay self-serve subscription payments.
-- razorpay_orders is written ONLY by the server (service role): one row per Razorpay order we
-- create, so the amount/store/package are fixed server-side and a payment can be matched back to
-- them (the browser never decides what was bought). finalize_razorpay_order is the single,
-- idempotent place a verified payment becomes a subscription_payments row + extended paid_until;
-- both the browser verify route and the webhook call it, whichever arrives first wins.

create table if not exists public.razorpay_orders (
  id bigint generated always as identity primary key,
  razorpay_order_id text not null unique,
  store_id bigint references public.stores (id) on delete set null,
  user_id uuid,
  plan_term text not null check (plan_term in ('6m', '12m')),
  amount_paise integer not null check (amount_paise >= 100),
  gst_percent numeric(5, 2) not null default 0,
  status text not null default 'created' check (status in ('created', 'paid', 'needs_review')),
  razorpay_payment_id text unique,
  subscription_payment_id bigint references public.subscription_payments (id) on delete set null,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists razorpay_orders_store_created_idx on public.razorpay_orders (store_id, created_at desc);

alter table public.razorpay_orders enable row level security;

drop policy if exists razorpay_orders_admin_select on public.razorpay_orders;
create policy razorpay_orders_admin_select on public.razorpay_orders
  for select to authenticated
  using ((select private.is_platform_admin()));

create or replace function public.finalize_razorpay_order(
  p_order_id text,
  p_payment_id text,
  p_amount_paise integer
)
returns bigint
language plpgsql
-- SECURITY INVOKER on purpose: it is only callable by service_role, and the stores guard trigger lets
-- service_role (current_user) change plan/paid_until but blocks the function owner. As DEFINER it failed.
security invoker
set search_path = ''
as $$
declare
  v_order public.razorpay_orders%rowtype;
  v_store record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_start date;
  v_end date;
  v_receipt text;
  v_id bigint;
  v_blocked boolean;
begin
  select * into v_order from public.razorpay_orders where razorpay_order_id = p_order_id for update;
  if v_order.id is null then
    raise exception 'unknown razorpay order';
  end if;

  -- Already finalized (verify route and webhook both fire): hand back the same receipt.
  if v_order.status in ('paid', 'needs_review') then
    return v_order.subscription_payment_id;
  end if;

  if v_order.amount_paise <> p_amount_paise then
    raise exception 'amount mismatch';
  end if;
  if v_order.store_id is null then
    raise exception 'store no longer exists';
  end if;

  select id, name, paid_until, subscription_status, is_active, closed_at
  into v_store from public.stores where id = v_order.store_id for update;
  if v_store.id is null then
    raise exception 'store no longer exists';
  end if;

  -- Renewing early stacks on the remaining time; a lapsed store starts from today.
  v_start := greatest(v_today, coalesce(v_store.paid_until, v_today));
  v_end := (v_start + make_interval(months => case v_order.plan_term when '6m' then 6 else 12 end))::date;

  perform pg_advisory_xact_lock(hashtext('subscription_receipt_number'));
  select 'SUB-' || to_char(v_today, 'YYYYMM') || '-' || lpad((count(*) + 1)::text, 4, '0')
  into v_receipt
  from public.subscription_payments
  where receipt_number like 'SUB-' || to_char(v_today, 'YYYYMM') || '-%';

  insert into public.subscription_payments (
    store_id, store_name, receipt_number, amount, method, paid_on,
    period_start, period_end, reference, note, recorded_by, gst_percent
  ) values (
    v_store.id, v_store.name, v_receipt, round(v_order.amount_paise / 100.0, 2), 'gateway', v_today,
    v_start, v_end, p_payment_id, 'Razorpay order ' || p_order_id, null, v_order.gst_percent
  ) returning id into v_id;

  -- A store an admin deliberately closed/suspended/deactivated is NOT silently reopened by a
  -- payment: the money is recorded and paid_until extended, but access stays as the admin set it
  -- and the order is flagged for a human to look at.
  v_blocked := v_store.closed_at is not null
    or v_store.subscription_status in ('suspended', 'canceled')
    or not v_store.is_active;

  if v_blocked then
    update public.stores
    set paid_until = greatest(coalesce(paid_until, v_end), v_end)
    where id = v_store.id;
  else
    update public.stores
    set paid_until = greatest(coalesce(paid_until, v_end), v_end),
        plan = 'pro',
        plan_term = v_order.plan_term,
        subscription_status = 'active'
    where id = v_store.id;
  end if;

  update public.razorpay_orders
  set status = case when v_blocked then 'needs_review' else 'paid' end,
      razorpay_payment_id = p_payment_id,
      subscription_payment_id = v_id,
      paid_at = now()
  where id = v_order.id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    v_order.user_id, v_store.id, 'store.subscription_paid_online', v_id::text,
    jsonb_build_object('receipt', v_receipt, 'razorpay_order', p_order_id, 'razorpay_payment', p_payment_id,
                       'plan_term', v_order.plan_term, 'amount_paise', v_order.amount_paise,
                       'period_start', v_start, 'period_end', v_end, 'needs_review', v_blocked)
  );

  return v_id;
end;
$$;

-- Server (service role) only: never callable from the browser.
revoke all on function public.finalize_razorpay_order(text, text, integer) from public, anon, authenticated;
grant execute on function public.finalize_razorpay_order(text, text, integer) to service_role;
