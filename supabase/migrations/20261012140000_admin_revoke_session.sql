-- Lets a platform admin sign a store's device out (support: "my counter PC is stuck
-- logged in", or ending a staff login that left with the shop's keys). Marks the
-- user_sessions row revoked, deletes the Supabase session so the device can't refresh
-- its login, and writes an audit entry. Platform admin only.
create or replace function public.admin_revoke_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.user_sessions%rowtype;
begin
  perform private.require_platform_admin();

  select * into v_row from public.user_sessions where id = p_session_id;
  if not found then
    raise exception 'session not found';
  end if;

  update public.user_sessions
  set revoked_at = coalesce(revoked_at, now())
  where id = p_session_id;

  delete from auth.sessions where id = p_session_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_row.store_id, 'admin.session_revoked', p_session_id::text,
    jsonb_build_object('user_id', v_row.user_id, 'device', v_row.device_label, 'device_class', v_row.device_class)
  );
end;
$$;

revoke all on function public.admin_revoke_session(uuid) from public, anon;
grant execute on function public.admin_revoke_session(uuid) to authenticated;
