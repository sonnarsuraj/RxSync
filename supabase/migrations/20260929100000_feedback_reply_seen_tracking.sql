-- Store owners had no way to know an admin had replied to their feedback
-- ticket — no email, no badge, nothing. Adds:
-- 1. store_reply_seen_at, so the app can tell "has a reply" apart from
--    "has a reply the store hasn't looked at yet".
-- 2. reply_updated_at, bumped only when store_message or the reply
--    attachment actually change — NOT the shared `updated_at` column, which
--    every column update bumps (private.set_updated_at()). Comparing against
--    `updated_at` would make an admin's later, reply-unrelated edit (e.g.
--    just changing status to 'resolved') falsely resurface an already-seen
--    reply as unseen.
-- 3. mark_feedback_replies_seen(), a narrow SECURITY DEFINER RPC the store
--    calls when it visits its own Feedback page. Deliberately NOT a new
--    UPDATE grant/RLS policy on the table — feedback_select_same_store and
--    feedback_insert_same_store are the only store-side policies that have
--    ever existed here, by design ("neither the submitter nor teammates can
--    [edit the ticket]" — see 20260806130000's own comment). A narrow RPC
--    that can only ever touch this one column, for the caller's own store,
--    preserves that guarantee exactly instead of loosening it. Uses
--    clock_timestamp(), not now() — now() is fixed at transaction start, so
--    a mark-seen transaction that blocks on a concurrent admin UPDATE's row
--    lock could otherwise commit a seen-timestamp already earlier than the
--    just-committed reply_updated_at.
-- 4. v_feedback_unseen_replies, security_invoker=true so it still enforces
--    feedback_select_same_store — needed because PostgREST can't filter on
--    a column-to-column comparison (store_reply_seen_at < reply_updated_at)
--    directly; the view precomputes it server-side instead.

alter table public.feedback add column store_reply_seen_at timestamptz;
alter table public.feedback add column reply_updated_at timestamptz;

-- Close the same insert-forgery hole already fixed for status/store_message/
-- admin_notes/reply_attachment_* (migrations 20260806150000, 20260807100000)
-- — a store user's own INSERT must not be able to pre-seed a far-future
-- store_reply_seen_at either, which would permanently suppress the unseen-
-- reply badge for that ticket even after a genuine future admin reply.
alter policy feedback_insert_same_store on feedback
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
    and status = 'open'
    and store_message is null
    and admin_notes is null
    and reply_attachment_path is null
    and reply_attachment_mime_type is null
    and store_reply_seen_at is null
  );

create or replace function private.feedback_set_reply_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.store_message is distinct from old.store_message
    or new.reply_attachment_path is distinct from old.reply_attachment_path
  then
    new.reply_updated_at = clock_timestamp();
  end if;
  return new;
end;
$$;

create trigger feedback_set_reply_updated_at before update on public.feedback
  for each row execute function private.feedback_set_reply_updated_at();

create or replace function public.mark_feedback_replies_seen()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id bigint;
begin
  select store_id into v_store_id from public.profiles where id = (select auth.uid());
  if v_store_id is null then
    return;
  end if;

  update public.feedback
  set store_reply_seen_at = clock_timestamp()
  where store_id = v_store_id
    and store_message is not null
    and (store_reply_seen_at is null or store_reply_seen_at < reply_updated_at);
end;
$$;

create or replace view public.v_feedback_unseen_replies
with (security_invoker = true)
as
select id, store_id
from public.feedback
where store_message is not null
  and (store_reply_seen_at is null or store_reply_seen_at < reply_updated_at);

comment on view public.v_feedback_unseen_replies is
  'Feedback rows with a reply the submitting store has not seen since the reply last changed. security_invoker so it still enforces feedback_select_same_store.';

grant select on public.v_feedback_unseen_replies to authenticated;
