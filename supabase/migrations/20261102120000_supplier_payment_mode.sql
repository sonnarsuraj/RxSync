-- How a supplier payment was made, so the cash book can deduct cash paid out of the drawer.
-- Additive only: a nullable column. Rows recorded before this stay null and are never counted as cash.
alter table public.supplier_payable_transactions
  add column if not exists payment_mode text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'supplier_payable_transactions_payment_mode_check'
  ) then
    alter table public.supplier_payable_transactions
      add constraint supplier_payable_transactions_payment_mode_check
      check (payment_mode is null or payment_mode in ('cash', 'upi', 'bank', 'other'));
  end if;
end $$;

-- A reversal carries the original's payment mode, so a reversed cash payment puts the cash back in the drawer.
create or replace function public.reverse_supplier_payment(
  p_transaction_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_tx record;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_role is null
     or v_caller_role not in ('owner', 'pharmacist', 'accountant', 'platform_admin') then
    raise exception 'not allowed to reverse payments';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required to reverse a payment';
  end if;

  select id, store_id, supplier_id, purchase_id, type, amount, payment_mode into v_tx
  from public.supplier_payable_transactions
  where id = p_transaction_id
  for update;

  if v_tx.id is null or v_tx.store_id <> v_caller_store_id then
    raise exception 'payment % not found for this store', p_transaction_id;
  end if;

  if v_tx.type <> 'payment' or v_tx.purchase_id is not null then
    raise exception 'only a standalone payment can be reversed';
  end if;

  if exists (select 1 from public.supplier_payable_transactions where reversal_of = p_transaction_id) then
    raise exception 'payment already reversed';
  end if;

  insert into public.supplier_payable_transactions (
    store_id, supplier_id, type, amount, note, created_by, reversal_of, payment_mode
  ) values (
    v_tx.store_id, v_tx.supplier_id, 'adjustment', -v_tx.amount,
    'Payment reversed: ' || trim(p_reason), (select auth.uid()), p_transaction_id, v_tx.payment_mode
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_tx.store_id, 'supplier_payment.reverse', p_transaction_id::text,
    jsonb_build_object('supplier_id', v_tx.supplier_id, 'amount', v_tx.amount, 'reason', trim(p_reason))
  );
end;
$$;

grant execute on function public.reverse_supplier_payment(bigint, text) to authenticated;
