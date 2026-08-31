-- Security Hardening: Audit Logs & Login Rate Limiting

-- ---------------------------------------------------------------------------
-- 1. Audit Logs Table
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  store_id bigint references public.stores(id) on delete set null,
  action text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  ip_address text
);

create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_store_id on public.audit_logs (store_id);
create index if not exists idx_audit_logs_action on public.audit_logs (action);

alter table public.audit_logs enable row level security;

-- Platform admins can view all audit logs
create policy audit_logs_platform_admin_select on public.audit_logs
  for select
  to authenticated
  using ((select private.is_platform_admin()));

-- Store owners can view audit logs for their store
create policy audit_logs_store_owner_select on public.audit_logs
  for select
  to authenticated
  using (
    store_id = (select private.current_store_id())
    and (select private.current_role()) in ('owner', 'platform_admin')
  );

-- Helper function to record audit logs securely from server actions / RPCs.
-- Must live in the `public` schema, not `private` — only `public`/`graphql_public`
-- are exposed to PostgREST (supabase/config.toml), so a `private.*` function can
-- never be reached via `.rpc()` from application code; it would silently 404 on
-- every call (supabase-js doesn't throw on a Postgrest error by default), making
-- every audit log call a silent no-op. Locked down via explicit grants below
-- instead, since it's only ever meant to be called with the service-role key.
create or replace function public.log_audit_event(
  p_actor_id uuid,
  p_store_id bigint,
  p_action text,
  p_target_id text default null,
  p_details jsonb default '{}'::jsonb,
  p_ip_address text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, store_id, action, target_id, details, ip_address)
  values (p_actor_id, p_store_id, p_action, p_target_id, coalesce(p_details, '{}'::jsonb), p_ip_address);
$$;

-- Only the server (service-role key) records audit events — never a direct
-- client call with the anon/authenticated key, which would let anyone forge
-- arbitrary audit log rows (fake actor_id, fake action) since this function
-- is security definer and bypasses audit_logs' own RLS by design.
--
-- This project's `postgres` role has a database-level default privilege
-- (`alter default privileges in schema public grant execute on functions to
-- anon, authenticated, service_role`) that grants EXECUTE on every NEW public
-- function directly to anon/authenticated at creation time — this is a
-- Supabase-project-level setting, not inherited via the PUBLIC pseudo-role, so
-- `revoke ... from public` alone does NOT remove it (confirmed live: the first
-- deploy of this migration left anon/authenticated with EXECUTE despite that
-- line). Must revoke from anon/authenticated explicitly, every time a new
-- SECURITY DEFINER function is added that shouldn't be client-callable.
revoke execute on function public.log_audit_event(uuid, bigint, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.log_audit_event(uuid, bigint, text, text, jsonb, text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Login Rate Limiting Table & Function
-- ---------------------------------------------------------------------------
create table if not exists public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  ip_address text not null,
  attempted_at timestamptz not null default now(),
  success boolean not null default false
);

create index if not exists idx_login_attempts_lookup on public.login_attempts (email, ip_address, attempted_at desc);

alter table public.login_attempts enable row level security;

-- Only server / security definer can interact with login attempts
create policy login_attempts_no_direct_access on public.login_attempts
  for all
  to public
  using (false);

-- Atomic Function: Check rate limit and (optionally) record an attempt.
-- p_check_only=true performs a read-only status check with zero side effects — used to
-- gate the credential attempt itself without pre-emptively counting it as a failure.
create or replace function public.check_and_record_login_attempt(
  p_email text,
  p_ip text,
  p_success boolean default false,
  p_check_only boolean default false
)
returns table (
  is_blocked boolean,
  remaining_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window_start timestamptz := now() - interval '15 minutes';
  v_failed_count integer;
  v_last_attempt timestamptz;
  v_max_failed constant integer := 5;
begin
  -- Normalize email
  p_email := lower(trim(coalesce(p_email, '')));
  p_ip := trim(coalesce(p_ip, 'unknown'));

  -- Clean up attempts older than 24 hours to keep table compact (skip on a pure read
  -- so a status check never has a write side effect).
  if not p_check_only then
    delete from public.login_attempts where attempted_at < now() - interval '24 hours';
  end if;

  -- Count recent failed attempts for this email OR ip in the last 15 minutes
  select count(*), max(attempted_at)
  into v_failed_count, v_last_attempt
  from public.login_attempts
  where (email = p_email or ip_address = p_ip)
    and attempted_at >= v_window_start
    and success = false;

  -- If already at or above threshold and this is a check before credentials attempt
  if v_failed_count >= v_max_failed then
    return query select
      true as is_blocked,
      greatest(0, extract(epoch from (v_last_attempt + interval '15 minutes' - now()))::integer) as remaining_seconds;
    return;
  end if;

  if p_check_only then
    return query select false, 0;
    return;
  end if;

  -- Record this attempt
  if p_success then
    -- On successful login, clear failed attempts for this user/ip
    delete from public.login_attempts
    where (email = p_email or ip_address = p_ip)
      and success = false;

    return query select false, 0;
  else
    -- Log failed attempt
    insert into public.login_attempts (email, ip_address, attempted_at, success)
    values (p_email, p_ip, now(), false);

    v_failed_count := v_failed_count + 1;

    if v_failed_count >= v_max_failed then
      return query select true, 900;
    else
      return query select false, 0;
    end if;
  end if;
end;
$$;

-- Without an explicit revoke, this project's default privileges grant EXECUTE on
-- every new public function directly to anon/authenticated (see the longer note
-- on log_audit_event above — revoke from public alone does not remove this) —
-- since this function is security definer (bypasses login_attempts' own
-- `using (false)` RLS by design), any caller with just the anon/authenticated key
-- could hit it directly over PostgREST with p_success:true to wipe another
-- account's failed-attempt history, defeating the rate limit entirely. Only the
-- server (service-role key, as auth.ts already uses) should ever call this.
revoke execute on function public.check_and_record_login_attempt(text, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.check_and_record_login_attempt(text, text, boolean, boolean) to service_role;
