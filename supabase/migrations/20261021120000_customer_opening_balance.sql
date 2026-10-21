-- Opening balances for customers (udhaar brought forward from an old register / other software).
--
-- Customers' credit_balance is derived data: only an insert into customer_credit_transactions may change it, and
-- the app's direct insert policy only allows plain payments. So an opening balance goes through this
-- SECURITY DEFINER function, which checks the caller's role and store, writes one ledger row of the existing
-- 'adjustment' type, and records an audit_logs entry.
--
-- Semantics ("set", not "add"): p_amount is the customer's FULL opening balance (positive = the customer owes the
-- store, negative = the store owes the customer, i.e. an advance). Rows are marked is_opening, and the function only
-- inserts the DIFFERENCE between the requested amount and the opening rows already there. That makes it safe to
-- re-run (the same file imported twice changes nothing) and allows a correction later, with the full history kept
-- in the ledger and the audit log.

alter table public.customer_credit_transactions
  add column if not exists is_opening boolean not null default false;

create index if not exists customer_credit_transactions_opening_idx
  on public.customer_credit_transactions (customer_id)
  where is_opening;

-- The app may only write plain payments straight into the ledger; make sure that path can never mint "opening" rows.
drop policy if exists credit_txn_insert on public.customer_credit_transactions;
create policy credit_txn_insert on public.customer_credit_transactions
  for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (
      store_id = (select private.current_store_id())
      and type = 'payment'::public.credit_transaction_type
      and created_by = (select auth.uid())
      and amount < 0
      and sale_id is null
      and reversal_of is null
      and is_opening = false
    )
  );

create or replace function public.set_customer_opening_balances(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_store_id bigint;
  v_role public.user_role;
  v_item jsonb;
  v_results jsonb := '[]'::jsonb;
  v_customer_id bigint;
  v_cust_store bigint;
  v_amount numeric;
  v_as_of timestamptz;
  v_note text;
  v_had_opening boolean;
  v_current numeric;
  v_delta numeric;
  v_balance numeric;
begin
  select store_id, role into v_store_id, v_role
  from public.profiles
  where id = v_uid and is_active;

  if v_store_id is null or v_role is null
     or v_role not in ('owner', 'pharmacist', 'accountant', 'platform_admin') then
    raise exception 'not allowed to set opening balances';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be a JSON array';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'too many items in one call (max 500)';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_customer_id := (v_item ->> 'customer_id')::bigint;
      v_amount := round((v_item ->> 'amount')::numeric, 2);
      v_note := nullif(left(trim(coalesce(v_item ->> 'note', '')), 200), '');

      -- abs(NaN) / abs(Infinity) compare as larger than any number in Postgres, so this also rejects them.
      if v_amount is null or abs(v_amount) >= 100000000 then
        raise exception 'amount must be a number below 10 crore';
      end if;

      if coalesce(v_item ->> 'as_of', '') <> '' then
        v_as_of := ((v_item ->> 'as_of')::date)::timestamp at time zone 'Asia/Kolkata';
        if v_as_of > now() then
          raise exception 'the "as of" date cannot be in the future';
        end if;
      else
        v_as_of := now();
      end if;

      -- Lock the customer row so two simultaneous calls cannot both compute the same difference.
      select store_id into v_cust_store from public.customers where id = v_customer_id for update;
      if v_cust_store is null or v_cust_store <> v_store_id then
        raise exception 'customer % not found for this store', v_customer_id;
      end if;

      select coalesce(sum(amount), 0), count(*) > 0 into v_current, v_had_opening
      from public.customer_credit_transactions
      where customer_id = v_customer_id and is_opening;

      v_delta := v_amount - v_current;

      if v_delta = 0 then
        select credit_balance into v_balance from public.customers where id = v_customer_id;
        v_results := v_results || jsonb_build_object(
          'customer_id', v_customer_id, 'status', 'unchanged', 'balance', v_balance);
      else
        insert into public.customer_credit_transactions (
          store_id, customer_id, type, amount, note, created_by, created_at, is_opening
        ) values (
          v_store_id, v_customer_id, 'adjustment', v_delta,
          case
            when v_had_opening then 'Opening balance corrected (was ' || v_current::text || ', now ' || v_amount::text || ')'
            else 'Opening balance (brought forward)'
          end || coalesce(' - ' || v_note, ''),
          v_uid, v_as_of, true
        );

        insert into public.audit_logs (actor_id, store_id, action, target_id, details)
        values (
          v_uid, v_store_id, 'customer.opening_balance', v_customer_id::text,
          jsonb_build_object('previous', v_current, 'new', v_amount, 'change', v_delta,
                             'as_of', v_as_of, 'note', v_note)
        );

        select credit_balance into v_balance from public.customers where id = v_customer_id;
        v_results := v_results || jsonb_build_object(
          'customer_id', v_customer_id, 'status', 'set', 'balance', v_balance);
      end if;
    exception when others then
      -- Only this customer's work is rolled back; the rest of the batch still goes through.
      v_results := v_results || jsonb_build_object(
        'customer_id', v_item ->> 'customer_id', 'status', 'error', 'message', sqlerrm);
    end;
  end loop;

  return v_results;
end;
$$;

-- This project's default privileges hand EXECUTE on every new public function to anon, so revoke it explicitly
-- (revoking from PUBLIC alone is not enough) and grant it back to signed-in users only.
revoke all on function public.set_customer_opening_balances(jsonb) from public, anon;
grant execute on function public.set_customer_opening_balances(jsonb) to authenticated;
