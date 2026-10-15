-- Plan upgrades with credit for unused time.
-- kind: 'new' (not paid up / lapsed), 'renew' (same package, stacked on the remaining time),
--       'upgrade' (6 months -> 12 months: pays the 12-month price minus the unused value of the 6-month
--       period; the new 12 months run from today instead of stacking). Decided on the server when the order
--       is created and stored here, so the amount charged and the period granted can never disagree.
alter table public.razorpay_orders
  add column if not exists kind text not null default 'new' check (kind in ('new', 'renew', 'upgrade')),
  add column if not exists list_paise integer,
  add column if not exists credit_paise integer not null default 0 check (credit_paise >= 0);

create or replace function public.finalize_razorpay_order(
  p_order_id text,
  p_payment_id text,
  p_amount_paise integer
)
returns bigint
language plpgsql
-- SECURITY INVOKER on purpose: only service_role can call it, and the stores guard trigger lets
-- service_role (current_user) change plan/paid_until but blocks the function owner.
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
  v_note text;
begin
  select * into v_order from public.razorpay_orders where razorpay_order_id = p_order_id for update;
  if v_order.id is null then
    raise exception 'unknown razorpay order';
  end if;

  -- Already finalized (verify route, webhook and reconcile can all fire): hand back the same receipt.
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

  if v_order.kind = 'upgrade' then
    -- The unused 6-month value was already deducted from the price; the full new term starts today.
    v_start := v_today;
    v_note := 'Razorpay order ' || p_order_id || ' · upgrade to 12 months, credit ₹' || round(v_order.credit_paise / 100.0, 2);
  else
    -- Renewing early stacks on the remaining time; a lapsed store starts from today.
    v_start := greatest(v_today, coalesce(v_store.paid_until, v_today));
    v_note := 'Razorpay order ' || p_order_id;
  end if;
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
    v_start, v_end, p_payment_id, v_note, null, v_order.gst_percent
  ) returning id into v_id;

  -- A store an admin deliberately closed/suspended/deactivated is NOT silently reopened by a payment:
  -- the money is recorded and paid_until extended, but access stays as the admin set it and the order
  -- is flagged for a human to look at.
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
                       'plan_term', v_order.plan_term, 'kind', v_order.kind, 'amount_paise', v_order.amount_paise,
                       'credit_paise', v_order.credit_paise, 'period_start', v_start, 'period_end', v_end,
                       'needs_review', v_blocked)
  );

  return v_id;
end;
$$;

revoke all on function public.finalize_razorpay_order(text, text, integer) from public, anon, authenticated;
grant execute on function public.finalize_razorpay_order(text, text, integer) to service_role;
