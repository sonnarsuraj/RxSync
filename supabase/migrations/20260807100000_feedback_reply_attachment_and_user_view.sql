-- Two related feedback-module gaps, both reported live by Suraj:
-- 1. A store user could see the paperclip icon on their own submitted
--    ticket but had no way to actually view it — getFeedbackAttachmentUrl()
--    was hard-restricted to platform_admin, even though
--    feedback_attachments_select already lets a same-store user read their
--    own folder. Fixed at the action level (feedback.ts), not RLS — no
--    table/storage change needed for this half.
-- 2. Admin could only reply with plain text (store_message). Admin should
--    also be able to attach a file (image/video/PDF) to that reply so the
--    store can see proof of a fix, a corrected report, etc.

alter table feedback add column reply_attachment_path text;
alter table feedback add column reply_attachment_mime_type text;

-- Close the same insert-forgery hole already fixed for status/store_message/
-- admin_notes (migration 20260806150000) — a store user's own INSERT must
-- not be able to pre-seed a fake admin reply attachment either.
alter policy feedback_insert_same_store on feedback
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
    and status = 'open'
    and store_message is null
    and admin_notes is null
    and reply_attachment_path is null
    and reply_attachment_mime_type is null
  );

-- Admin needs to upload into a STORE's folder (not their own — platform
-- admins aren't scoped to a store_id, so the existing same-store-only
-- insert policy never matches for them). Mirrors the "or is_platform_admin()"
-- escape hatch feedback_attachments_select already has.
create policy feedback_attachments_admin_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'feedback-attachments'
    and (select private.is_platform_admin())
  );

-- Admin replies may include a PDF (e.g. a corrected invoice/report), not
-- just images/video like the original submission attachment.
update storage.buckets
set allowed_mime_types = array[
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'video/mp4', 'video/webm', 'video/quicktime',
  'application/pdf'
]
where id = 'feedback-attachments';
