-- Per-user limit on the in-app assistant (2026-11-24).
--
-- /api/chat had no per-user limit: one signed-in user (a trial store included) could send requests in a loop and
-- use up the shared AI provider quota (a hard DAILY cap on the free tier, live-observed 2026-09-30), taking the
-- assistant down for every store until the next day. Counted in the database, not in memory, because Vercel runs
-- many short-lived instances.
--
-- Hourly buckets per user. Limits live here (not as parameters) so a client calling the RPC directly can't raise
-- its own allowance; doing so only spends its own quota faster.

create table if not exists public.chat_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  hour_start timestamptz not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (user_id, hour_start)
);

comment on table public.chat_usage is
  'Assistant requests per user per hour. Written only by public.consume_chat_request(); no client access.';

-- No policies: nobody reads or writes it directly. Not tenant business data (like login_attempts), so no store_id
-- and no billing-gate trigger.
alter table public.chat_usage enable row level security;
revoke all on table public.chat_usage from public, anon, authenticated;

create or replace function public.consume_chat_request()
returns table (allowed boolean, retry_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_per_hour constant integer := 40;
  c_per_day constant integer := 200;
  v_uid uuid := (select auth.uid());
  v_hour timestamptz := date_trunc('hour', now());
  v_hour_n integer;
  v_day_n integer;
  v_oldest timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  -- Two tabs sending at once must not both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('chat_usage:' || v_uid::text, 0));

  select coalesce(sum(requests) filter (where hour_start = v_hour), 0),
         coalesce(sum(requests), 0),
         min(hour_start)
  into v_hour_n, v_day_n, v_oldest
  from public.chat_usage
  where user_id = v_uid and hour_start > v_hour - interval '24 hours';

  if v_hour_n >= c_per_hour then
    return query select false, v_hour + interval '1 hour';
    return;
  end if;
  if v_day_n >= c_per_day then
    -- The rolling 24 hours frees up when the oldest counted hour drops out.
    return query select false, v_oldest + interval '24 hours';
    return;
  end if;

  insert into public.chat_usage (user_id, hour_start, requests)
  values (v_uid, v_hour, 1)
  on conflict (user_id, hour_start) do update set requests = public.chat_usage.requests + 1;

  -- Keep the table small: this user's buckets older than the window are never read again.
  delete from public.chat_usage where user_id = v_uid and hour_start < v_hour - interval '2 days';

  return query select true, null::timestamptz;
end;
$$;

revoke all on function public.consume_chat_request() from public, anon;
grant execute on function public.consume_chat_request() to authenticated;

notify pgrst, 'reload schema';
