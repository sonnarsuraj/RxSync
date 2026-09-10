-- Billing/subscription gating was only enforced at the UI redirect layer
-- (dashboard/layout.tsx -> getAccountAccessBlock()) — a suspended, trial-ended,
-- past-due, or canceled store's Server Actions and RPCs still worked fine if
-- called directly (curl, a saved request, or a modified client), since none
-- of that logic reached the database. This closes that gap by mirroring
-- getAccountAccessBlock()'s exact rule (src/lib/auth/account-access.ts) as a
-- database-level write gate, enforced via BEFORE triggers on every
-- tenant-scoped business table.
--
-- private.store_in_good_standing() is the single source of truth for "is
-- this store allowed to write" — it must stay logically identical to
-- getAccountAccessBlock() (fails CLOSED: only 'trial' within its window, and
-- 'active', both also requiring is_active, are allowed; everything else,
-- including any future/unrecognized status, is blocked).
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
  from public.stores s
  where s.id = p_store_id;
$$;

-- Shared BEFORE INSERT/UPDATE/DELETE trigger function, attached to every
-- tenant-scoped table below. Bypassed the same way the existing
-- enforce_profile_update_rules / enforce_store_update_rules triggers are:
-- service_role (this app's own Server Actions, which already did their own
-- authorization check before reaching the admin client) and platform admins
-- (who may act on any store, per the same rule already established for
-- profiles/stores). Everyone else is blocked from writing to a row whose
-- store isn't in good standing, regardless of how the write reaches the
-- table — a direct RLS-governed client call, or a nested call from a
-- SECURITY DEFINER RPC like create_sale/create_purchase/adjust_stock (all
-- owned by `postgres`, so current_user inside them is never 'service_role';
-- the good-standing check below is keyed off the row's own store_id, not
-- the caller's Postgres role, so it applies correctly either way).
create or replace function private.enforce_store_good_standing()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_store_id bigint;
begin
  if current_user = 'service_role' or (select private.is_platform_admin()) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  v_store_id := case when tg_op = 'DELETE' then old.store_id else new.store_id end;

  if not coalesce((select private.store_in_good_standing(v_store_id)), false) then
    raise exception 'this store''s subscription is not active; writes are disabled until billing is resolved'
      using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

-- Deliberately excluded from the tables below:
--   - audit_logs: system-written logging, including the record of the
--     suspension/status-change itself and admin actions on a blocked store.
--     Blocking this would destroy the audit trail exactly when it matters
--     most.
--   - feedback: a suspended customer must still be able to complain, dispute
--     the suspension, or ask about cancelling — locking this out works
--     against the business.
--   - stores: already has its own dedicated enforce_store_update_rules
--     trigger locking plan/subscription_status/is_active/trial_ends_at.
--     Cosmetic fields (name/phone/address) aren't a revenue-leakage vector,
--     so left editable regardless of billing status.
--   - v_expiring_batches, v_low_stock: views over already-gated base tables
--     (medicine_batches), not directly written to.
do $$
declare
  t text;
begin
  foreach t in array array[
    'chat_conversations',
    'customer_credit_transactions',
    'customers',
    'expenses',
    'medicine_batches',
    'medicines',
    'profiles',
    'purchase_returns',
    'purchases',
    'sale_returns',
    'sales',
    'stock_adjustments',
    'supplier_payable_transactions',
    'suppliers'
  ]
  loop
    execute format(
      'drop trigger if exists %I on public.%I',
      t || '_enforce_good_standing', t
    );
    execute format(
      'create trigger %I before insert or update or delete on public.%I for each row execute function private.enforce_store_good_standing()',
      t || '_enforce_good_standing', t
    );
  end loop;
end;
$$;

grant execute on function private.store_in_good_standing(bigint) to service_role, authenticated;
grant execute on function private.enforce_store_good_standing() to service_role, authenticated;
