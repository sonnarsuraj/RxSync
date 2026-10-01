-- Staff sometimes click the wrong payment mode at the counter (cash instead
-- of Udhaar, or vice versa) and only notice later while reviewing Daily
-- Collection. There was no way to fix this short of a raw SQL edit — this
-- adds a proper RPC that corrects payment_mode/amount_paid/customer_id on an
-- already-completed sale and reconciles customer_credit_transactions to
-- match, instead of just rewriting the label.
--
-- Ledger convention (see brain.md): never rewrite/delete an existing
-- customer_credit_transactions row — append an 'adjustment' row for the
-- delta instead. Reversal math sums *all* rows tied to this sale_id (not
-- just the original 'sale_credit' posting), matching the same gotcha already
-- handled in update_purchase/delete_purchase for supplier_payable_transactions.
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

  select coalesce(sum(amount), 0) into v_old_credit_sum
  from public.customer_credit_transactions
  where sale_id = p_sale_id;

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
    -- Same customer (or still none) — only the net delta needs posting.
    v_delta := v_credit_amount - v_old_credit_sum;
    if v_delta <> 0 then
      if v_credit_amount > 0 and v_new_customer_id is not null then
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

  update public.sales
  set payment_mode = p_payment_mode,
      amount_paid = p_amount_paid,
      customer_id = v_new_customer_id
  where id = p_sale_id;
end;
$$;

grant execute on function public.update_sale_payment(bigint, bigint, public.payment_mode, numeric, bigint) to authenticated;
