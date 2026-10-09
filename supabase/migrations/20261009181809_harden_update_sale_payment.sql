-- Edit Payment hardening (2026-10-09). Found live: on a ₹1,700 walk-in bill,
-- the Edit Payment dialog saved "amount paid ₹30,000" with a success toast.
-- update_sale_payment accepted any non-negative amount, from any active
-- staff member, with no reason, no history and no concurrency check.
--
-- Now, matching Edit Bill / Cancel Bill:
--   * owner / pharmacist only, mandatory reason; each change is written to
--     sale_revisions (shown on the invoice as Edit history, never printed)
--     and audit_logs
--   * 0 <= amount paid <= bill total (NaN/Infinity refused)
--   * optimistic lock on sales.updated_at (the dialog loads the bill fresh)
--   * a no-op save is refused
--   * a bill that has a return can't be moved to a different customer: the
--     return's credit row stays on the old customer, so moving the bill
--     would split it across two ledgers (known gap, see brain.md)
--   * the credit-limit check only applies when the customer now owes MORE;
--     the old code also blocked a reduction for an already-over-limit
--     customer
--
-- Ledger rules are unchanged: this sale's own postings are its note-is-null
-- rows (returns and cancellations carry a note); post only the delta, as an
-- 'adjustment', and fully re-post when the customer changes.
--
-- The old 5-argument signature is dropped so nothing can bypass these checks.
-- Deploy note: until the matching app code is live, the old app's Edit
-- Payment save fails cleanly (function not found) instead of misbehaving.

drop function if exists public.update_sale_payment(bigint, bigint, public.payment_mode, numeric, bigint);

create or replace function public.update_sale_payment(
  p_sale_id bigint,
  p_store_id bigint,
  p_payment_mode public.payment_mode,
  p_amount_paid numeric,
  p_customer_id bigint,
  p_reason text,
  p_expected_updated_at timestamptz
)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_sale public.sales%rowtype;
  v_reason text;
  v_new_customer_id bigint;
  v_has_returns boolean;
  v_credit_amount numeric(12, 2);
  v_old_credit_sum numeric(12, 2);
  v_delta numeric(12, 2);
  v_customer_balance numeric(12, 2);
  v_customer_credit_limit numeric(12, 2);
  v_revision integer;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = v_uid and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to edit a sale for this store';
  end if;

  if v_caller_role is null or v_caller_role not in ('owner', 'pharmacist', 'platform_admin') then
    raise exception 'only an owner or pharmacist can edit a payment';
  end if;

  if p_reason is null or p_reason !~ '\S' then
    raise exception 'a reason is required to edit a payment';
  end if;
  v_reason := btrim(p_reason, E' \t\r\n');

  if p_amount_paid is null or p_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;

  -- NaN sorts above every number in Postgres; NaN and Infinity both fail this.
  if not (p_amount_paid < 1e12) then
    raise exception 'amount paid must be a valid amount';
  end if;

  if p_payment_mode is null then
    raise exception 'payment mode is required';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  if v_sale.status <> 'completed' then
    raise exception 'only a completed sale''s payment can be edited';
  end if;

  if p_expected_updated_at is null or v_sale.updated_at <> p_expected_updated_at then
    raise exception 'bill was changed by someone else — reload and try again';
  end if;

  if p_amount_paid > v_sale.total then
    raise exception 'amount paid cannot be more than the bill total';
  end if;

  v_new_customer_id := p_customer_id;

  if v_new_customer_id is distinct from v_sale.customer_id
     and v_new_customer_id is not null
     and not exists (
       select 1 from public.customers
       where id = v_new_customer_id and store_id = p_store_id and is_active
     )
  then
    raise exception 'customer % not found for this store', v_new_customer_id;
  end if;

  v_has_returns := exists (select 1 from public.sale_returns where sale_id = p_sale_id);
  if v_has_returns and v_new_customer_id is distinct from v_sale.customer_id then
    raise exception 'bill has returns — its customer can no longer be changed';
  end if;

  if p_payment_mode = v_sale.payment_mode
     and p_amount_paid = v_sale.amount_paid
     and v_new_customer_id is not distinct from v_sale.customer_id
  then
    raise exception 'nothing changed on this bill';
  end if;

  v_credit_amount := round(v_sale.total, 2) - p_amount_paid;
  if v_credit_amount > 0 and v_new_customer_id is null then
    raise exception 'a customer must be selected to sell on credit';
  end if;

  select coalesce(sum(amount), 0) into v_old_credit_sum
  from public.customer_credit_transactions
  where sale_id = p_sale_id and note is null;

  if v_new_customer_id is distinct from v_sale.customer_id then
    -- Customer changes: fully reverse the old customer's share, post fresh
    -- against the new one (never net across two customers' ledgers).
    if v_sale.customer_id is not null and v_old_credit_sum <> 0 then
      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, created_by
      ) values (
        p_store_id, v_sale.customer_id, p_sale_id, 'adjustment', -v_old_credit_sum, v_uid
      );
    end if;

    if v_credit_amount > 0 then
      select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
      from public.customers
      where id = v_new_customer_id and store_id = p_store_id
      for update;

      if v_customer_credit_limit is not null and (v_customer_balance + v_credit_amount) > v_customer_credit_limit then
        raise exception 'sale declined: would put customer balance at % against a credit limit of %',
          v_customer_balance + v_credit_amount, v_customer_credit_limit;
      end if;

      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, created_by
      ) values (
        p_store_id, v_new_customer_id, p_sale_id, 'adjustment', v_credit_amount, v_uid
      );
    end if;
  elsif v_new_customer_id is not null then
    v_delta := v_credit_amount - v_old_credit_sum;
    if v_delta <> 0 then
      if v_delta > 0 then
        select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
        from public.customers
        where id = v_new_customer_id and store_id = p_store_id
        for update;

        if v_customer_credit_limit is not null and (v_customer_balance + v_delta) > v_customer_credit_limit then
          raise exception 'sale declined: would put customer balance at % against a credit limit of %',
            v_customer_balance + v_delta, v_customer_credit_limit;
        end if;
      end if;

      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, created_by
      ) values (
        p_store_id, v_new_customer_id, p_sale_id, 'adjustment', v_delta, v_uid
      );
    end if;
  end if;

  update public.sales
  set payment_mode = p_payment_mode,
      amount_paid = p_amount_paid,
      customer_id = v_new_customer_id,
      edit_count = edit_count + 1,
      last_edited_at = now(),
      last_edited_by = v_uid
  where id = p_sale_id;

  v_revision := v_sale.edit_count + 1;

  insert into public.sale_revisions (
    store_id, sale_id, revision_no, edited_by, reason,
    before_total, after_total, before_amount_paid, after_amount_paid,
    changes, before_snapshot
  ) values (
    p_store_id, p_sale_id, v_revision, v_uid, v_reason,
    v_sale.total, v_sale.total, v_sale.amount_paid, p_amount_paid,
    '[]'::jsonb,
    jsonb_build_object(
      'kind', 'payment',
      'payment_mode', v_sale.payment_mode,
      'customer_id', v_sale.customer_id,
      'amount_paid', v_sale.amount_paid,
      'after', jsonb_build_object(
        'payment_mode', p_payment_mode,
        'customer_id', v_new_customer_id,
        'amount_paid', p_amount_paid
      )
    )
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    v_uid, p_store_id, 'sale.payment_edit', p_sale_id::text,
    jsonb_build_object(
      'sale_number', v_sale.sale_number,
      'reason', v_reason,
      'revision', v_revision,
      'before', jsonb_build_object('payment_mode', v_sale.payment_mode, 'amount_paid', v_sale.amount_paid, 'customer_id', v_sale.customer_id),
      'after', jsonb_build_object('payment_mode', p_payment_mode, 'amount_paid', p_amount_paid, 'customer_id', v_new_customer_id)
    )
  );

  return v_revision;
end;
$function$;

revoke all on function public.update_sale_payment(bigint, bigint, public.payment_mode, numeric, bigint, text, timestamptz) from public, anon;
grant execute on function public.update_sale_payment(bigint, bigint, public.payment_mode, numeric, bigint, text, timestamptz) to authenticated;
