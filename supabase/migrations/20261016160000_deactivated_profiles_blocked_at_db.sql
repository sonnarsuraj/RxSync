-- A deactivated team member (profiles.is_active = false) was only turned away by
-- dashboard/layout.tsx's page redirect. Server Actions, RPCs and direct REST calls
-- with a still-valid session never pass through that layout, and the RLS helpers
-- ignored is_active, so a deactivated login kept full store access until its token
-- expired. The helpers now return null for an inactive profile, so every policy that
-- scopes by store/role denies them at the database.

create or replace function private.current_store_id()
returns bigint
language sql
security definer
stable
set search_path = ''
as $$
  select store_id from public.profiles
  where id = (select auth.uid()) and is_active;
$$;

create or replace function private.current_role()
returns public.user_role
language sql
security definer
stable
set search_path = ''
as $$
  select role from public.profiles
  where id = (select auth.uid()) and is_active;
$$;

-- profiles_select scoped everything through current_store_id(), which is now null for
-- an inactive user. They must still read their OWN row so the layout can show the
-- "account suspended" page instead of treating them as signed out.
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or id = (select auth.uid())
    or store_id = (select private.current_store_id())
  );
