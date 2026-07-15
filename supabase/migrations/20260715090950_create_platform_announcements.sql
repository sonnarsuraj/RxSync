create type announcement_type as enum ('info', 'warning', 'success', 'destructive');

create table platform_announcements (
    id bigint generated always as identity primary key,
    title text not null,
    message text not null,
    type announcement_type not null default 'info',
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    created_by uuid references auth.users (id) on delete set null
);

-- Enable RLS
alter table platform_announcements enable row level security;

-- Policies

-- 1. All authenticated users can view active announcements
create policy "Authenticated users can view active announcements"
    on platform_announcements
    for select
    to authenticated
    using (is_active = true);

-- 2. Platform admins can do everything
create policy "Platform admins can manage announcements"
    on platform_announcements
    for all
    to authenticated
    using (auth.uid() in (
        select id from profiles where role = 'platform_admin'
    ))
    with check (auth.uid() in (
        select id from profiles where role = 'platform_admin'
    ));

-- Force a schema cache refresh after creating the table so PostgREST picks it up
notify pgrst, 'reload schema';
