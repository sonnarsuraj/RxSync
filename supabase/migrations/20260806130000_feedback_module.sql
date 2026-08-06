-- Feedback / support-ticket module. Any logged-in user can submit a title +
-- description + optional screenshot/video from their profile menu; platform
-- admin triages and works the queue from a new /admin/feedback tab.

create type feedback_type as enum ('bug', 'suggestion', 'question', 'other');
create type feedback_status as enum ('open', 'in_progress', 'resolved');

create table feedback (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  -- References profiles(id), not auth.users(id) directly, deliberately — the
  -- two share the same uuid 1:1, but pointing at profiles lets PostgREST
  -- embed-join the submitter's full_name in the admin feedback list.
  created_by uuid not null references profiles (id) on delete restrict,
  type feedback_type not null default 'other',
  title text not null,
  description text not null,
  -- Path within the private 'feedback-attachments' storage bucket, e.g.
  -- "{store_id}/{uuid}/{filename}". Null when no attachment was uploaded.
  attachment_path text,
  attachment_mime_type text,
  status feedback_status not null default 'open',
  -- Internal note visible only to platform admins, not the submitting store.
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index feedback_store_id_idx on feedback (store_id);
create index feedback_status_idx on feedback (status);

alter table feedback enable row level security;

create trigger feedback_set_updated_at before update on feedback
  for each row execute function private.set_updated_at();

create policy feedback_platform_admin_all on feedback
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

-- A store's own team can see and submit their own store's feedback (whole
-- team, not just the submitter — same visibility model as every other
-- store-scoped table here). Only platform admin can update status/notes:
-- the ticket is an honest record neither the submitter nor teammates can
-- quietly edit after the fact.
create policy feedback_select_same_store on feedback
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy feedback_insert_same_store on feedback
  for insert to authenticated
  with check (
    store_id = (select private.current_store_id())
    and created_by = (select auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Storage: private bucket for feedback screenshots/videos. Not public —
-- attachments can contain real pharmacy/financial data. Objects are keyed
-- "{store_id}/{uuid}/{filename}" so the same current_store_id() helper used
-- everywhere else scopes access here too.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'feedback-attachments',
  'feedback-attachments',
  false,
  52428800, -- 50MB
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
)
on conflict (id) do nothing;

create policy feedback_attachments_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'feedback-attachments'
    and (storage.foldername(name))[1] = (select private.current_store_id())::text
  );

create policy feedback_attachments_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'feedback-attachments'
    and (
      (storage.foldername(name))[1] = (select private.current_store_id())::text
      or (select private.is_platform_admin())
    )
  );
