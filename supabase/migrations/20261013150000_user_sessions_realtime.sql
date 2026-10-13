-- Instant sign-out of a device whose session was ended elsewhere.
--
-- When a second computer takes the slot ("end the other session and continue here"),
-- claim_session marks the old device's user_sessions row revoked. Without this, the old
-- device only noticed on its next poll or page load and kept working until then.
-- Publishing the table lets that device receive its own row's UPDATE over Realtime and
-- leave at once (src/components/session-heartbeat.tsx). RLS (user_sessions_select_own)
-- still applies, so a device only ever sees its own user's rows. The 20-second poll
-- remains as the fallback if the socket is down.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_sessions'
     )
  then
    alter publication supabase_realtime add table public.user_sessions;
  end if;
end
$$;
