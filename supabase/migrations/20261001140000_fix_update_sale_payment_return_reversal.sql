-- Second bug found reviewing update_sale_payment (20261001120001,
-- 20261001130000), found only after the first fix attempt for this one was
-- lost to a migration-version race (another session's `db push` recorded
-- version 20261001130000 against the original null-customer-only fix before
-- this one could be pushed under the same version — CREATE OR REPLACE never
-- re-runs for a version Postgres already has in its migration history, so
-- this needed its own version to actually take effect).
--
-- v_old_credit_sum summed *every* customer_credit_transactions row tied to
-- this sale_id, including a sale-return's own adjustment row
-- (create_sale_return tags those with note = 'Sale return ' || return_number
-- — the only distinguishing signal, there's no dedicated column). Editing a
-- sale's payment mode/customer after it had a partial return silently
-- re-posted the returned amount: v_credit_amount is computed purely from
-- sales.total (which a return never touches) and the new amount_paid, with
-- no awareness that part of the bill was already physically returned, so
-- reconciling against a sum that includes the return's own adjustment
-- effectively cancels the return out. Live-verified before this fix: a
-- ₹500 full-credit sale with a ₹100 return (ledger correctly down to ₹400)
-- went straight back to ₹500 after an unrelated update_sale_payment call
-- that only re-confirmed the same payment mode/customer.
--
-- Fix: v_old_credit_sum only sums this RPC's own prior corrections (note is
-- null) — not a sale-return's adjustment, which must keep applying
-- independently of whatever this RPC reconciles.
--
-- Known remaining gap, not fixed here: if a sale with an existing return
-- also has its *customer* reassigned, the return's adjustment stays on the
-- original customer's ledger rather than moving with the sale — reassigning
-- the customer on a returned sale was never handled either way, so this
-- isn't a regression, just not solved yet.
create or replace function public.update_sale_payment(
  p_sale_id bigint,
  p_store_id bigint,
  p_payment_mode public.payment_mode,
  p_amount_paid numeric,
  p_customer_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_total numeric(12, 2);
  v_old_customer_id bigint;
  v_status public.sale_status;
  v_new_customer_id bigint;
  v_credit_amount numeric(12, 2);
  v_old_credit_sum numeric(12, 2);
  v_delta numeric(12, 2);
  v_customer_balance numeric(12, 2);
  v_customer_credit_limit numeric(12, 2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to edit a sale for this store';
  end if;

  if p_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;

  select total, customer_id, status into v_total, v_old_customer_id, v_status
  from public.sales
  where id = p_sale_id and store_id = p_store_id
  for update;

  if v_total is null then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  if v_status <> 'completed' then
    raise exception 'only a completed sale''s payment mode can be edited';
  end if;

  v_new_customer_id := p_customer_id;

  if v_new_customer_id is not null
     and not exists (select 1 from public.customers where id = v_new_customer_id and store_id = p_store_id)
  then
    raise exception 'customer % not found for this store', v_new_customer_id;
  end if;

  v_credit_amount := round(v_total, 2) - p_amount_paid;
  if v_credit_amount > 0 and v_new_customer_id is null then
    raise exception 'a customer must be selected to sell on credit';
  end if;

  -- Only this RPC's own prior corrections (note is null) — a sale-return's
  -- adjustment row (note = 'Sale return ...') must keep applying
  -- independently of whatever gets reconciled here.
  select coalesce(sum(amount), 0) into v_old_credit_sum
  from public.customer_credit_transactions
  where sale_id = p_sale_id and note is null;

  if v_new_customer_id is distinct from v_old_customer_id then
    -- Customer is changing (null -> set, set -> null, or set -> a different
    -- one) — fully reverse this sale's old contribution against the old
    -- customer, then post fresh against the new one, rather than trying to
    -- net the two together across different customers' ledgers.
    if v_old_customer_id is not null and v_old_credit_sum <> 0 then
      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, created_by
      ) values (
        p_store_id, v_old_customer_id, p_sale_id, 'adjustment', -v_old_credit_sum, (select auth.uid())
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
        p_store_id, v_new_customer_id, p_sale_id, 'adjustment', v_credit_amount, (select auth.uid())
      );
    end if;
  else
    -- Same customer (or still none) — only the net delta needs posting, and
    -- only when there's actually someone to post it against: with no
    -- customer, v_old_credit_sum is always 0 (credit can't have been posted
    -- with no customer to post it to), so a non-zero delta here can only
    -- come from amount_paid now exceeding the sale total — not a real
    -- ledger event, just skip it, same as create_sale would.
    if v_new_customer_id is not null then
      v_delta := v_credit_amount - v_old_credit_sum;
      if v_delta <> 0 then
        if v_credit_amount > 0 then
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
          p_store_id, v_new_customer_id, p_sale_id, 'adjustment', v_delta, (select auth.uid())
        );
      end if;
    end if;
  end if;

  update public.sales
  set payment_mode = p_payment_mode,
      amount_paid = p_amount_paid,
      customer_id = v_new_customer_id
  where id = p_sale_id;
end;
$$;

grant execute on function public.update_sale_payment(bigint, bigint, public.payment_mode, numeric, bigint) to authenticated;
