-- Two related fixes, both discovered while investigating a code-review
-- finding that any store owner could self-promote to platform_admin (or
-- hijack another store) via a direct PATCH to their own profiles row.
--
-- 1. service_role (and authenticated) never had USAGE on the `private`
--    schema. Verified live via a disposable test row: an admin-client
--    update to profiles.is_active (the exact pattern team.ts's
--    toggleTeamMemberStatus uses) fails today with "permission denied for
--    schema private", because enforce_profile_update_rules' body calls
--    private.is_platform_admin()/current_store_id()/current_role() as
--    fresh nested calls, which (unlike the trigger's own invocation, or an
--    RLS USING-clause reference — both resolved without hitting this wall)
--    do require the executing role to have schema USAGE. This has been
--    silently broken since 20260713125109 shipped; today's fix restores it.
--
-- 2. enforce_profile_update_rules only checked WHO was making a
--    role/store_id/is_active change (via the trigger) and profiles' own
--    UPDATE policy's WITH CHECK only required id = auth.uid() — neither
--    validated WHAT the new value was being set to. Any self-serve owner
--    (every signup creates one) could therefore PATCH their own row's role
--    straight to 'platform_admin', or their own store_id to someone else's
--    store, using nothing but their own valid session — bypassing this
--    app's team.ts UI restriction entirely, since that restriction was
--    client-side only. Closed by: never allowing anyone (other than
--    platform_admin or the trusted service_role) to touch their OWN row's
--    role/store_id/is_active at all, and by validating an owner's edit to
--    a DIFFERENT profile in their store is limited to assigning
--    pharmacist/accountant/staff (never owner/platform_admin) and never
--    moves store_id.

grant usage on schema private to service_role, authenticated;

create or replace function private.enforce_profile_update_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     or new.store_id is distinct from old.store_id
     or new.is_active is distinct from old.is_active
  then
    -- service_role is only ever driven by this app's own Server Actions,
    -- which perform their own authorization check before reaching the
    -- admin client — the same trust boundary RLS itself already grants
    -- service_role via bypassrls.
    if current_user = 'service_role' then
      return new;
    end if;

    -- Platform admins may change anything, on any row.
    if (select private.is_platform_admin()) then
      return new;
    end if;

    -- Nobody else may change their OWN role/store_id/is_active — this is
    -- the exact self-escalation path being closed.
    if new.id = (select auth.uid()) then
      raise exception 'cannot change your own role, store_id, or active status';
    end if;

    -- Otherwise: only an owner acting on a *different* profile that
    -- already belongs to their own store may proceed.
    if not (
      old.store_id = (select private.current_store_id())
      and (select private.current_role()) = 'owner'
    ) then
      raise exception 'insufficient privileges to change role, store_id, or is_active';
    end if;

    if new.store_id is distinct from old.store_id then
      raise exception 'store_id cannot be changed via profile update';
    end if;

    if new.role is distinct from old.role and new.role not in ('pharmacist', 'accountant', 'staff') then
      raise exception 'owners may only assign the pharmacist, accountant, or staff role';
    end if;
  end if;
  return new;
end;
$$;
