-- feedback_insert_same_store only constrained store_id/created_by, so a
-- store user could bypass the app UI with a direct insert pre-setting
-- status/store_message/admin_notes on their own new ticket (e.g. insert it
-- already "resolved", or pre-seed a fake reply/internal note). No cross-
-- tenant impact — a user can only do this to their own ticket — but these
-- three fields are meant to be platform_admin-owned, so lock them at
-- creation time too: a fresh ticket must start 'open' with no admin-side
-- fields set, exactly what the app's own createFeedback() already does.
alter policy feedback_insert_same_store on feedback
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
    and status = 'open'
    and store_message is null
    and admin_notes is null
  );
