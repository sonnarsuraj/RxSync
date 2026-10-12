-- After a password reset every OTHER Supabase session is signed out
-- (auth.signOut scope "others"), but their user_sessions rows would keep counting
-- against the device limit for up to 5 minutes, so the person who just reset their
-- password could be told "you're already signed in elsewhere" about devices that are
-- already dead. Marks them revoked right away. Only touches the caller's own rows.
create or replace function public.revoke_my_other_sessions(p_keep_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  update public.user_sessions
  set revoked_at = coalesce(revoked_at, now())
  where user_id = v_uid
    and id <> p_keep_session_id
    and revoked_at is null;
end;
$$;

revoke all on function public.revoke_my_other_sessions(uuid) from public, anon;
grant execute on function public.revoke_my_other_sessions(uuid) to authenticated;
