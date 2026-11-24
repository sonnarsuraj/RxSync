-- Assistant "miss log" (2026-11-24).
--
-- The assistant now answers without AI, using keyword rules (src/lib/chat-offline.ts). Messages it can't match
-- are counted here so the platform admin can see the most common misses at /admin/chat-misses and add rules
-- for them. One row per store per normalised message with a hit counter, so the table stays small no matter
-- how often the same thing is asked.

create table if not exists public.chat_misses (
  store_id bigint not null references public.stores (id) on delete cascade,
  text_norm text not null check (char_length(text_norm) between 1 and 200),
  sample text not null check (char_length(sample) between 1 and 200),
  hits integer not null default 1 check (hits >= 1),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (store_id, text_norm)
);

create index if not exists chat_misses_last_seen_idx on public.chat_misses (last_seen desc);

comment on table public.chat_misses is
  'Assistant messages the offline rules could not answer, counted per store. Written only by public.record_chat_miss(); read by platform admins.';

-- Not tenant business data (like chat_usage): no billing-gate trigger. Stores never read or write it directly.
alter table public.chat_misses enable row level security;
revoke all on table public.chat_misses from public, anon, authenticated;
grant select on table public.chat_misses to authenticated;

drop policy if exists chat_misses_platform_admin_read on public.chat_misses;
create policy chat_misses_platform_admin_read on public.chat_misses
  for select to authenticated
  using ((select private.is_platform_admin()));

create or replace function public.record_chat_miss(p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store bigint := (select private.current_store_id());
  v_sample text := left(btrim(coalesce(p_text, '')), 200);
  v_norm text := left(regexp_replace(lower(v_sample), '\s+', ' ', 'g'), 200);
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  -- No store (platform admin outside a store) or nothing to record: nothing to do.
  if v_store is null or v_norm = '' then
    return;
  end if;

  insert into public.chat_misses (store_id, text_norm, sample)
  values (v_store, v_norm, v_sample)
  on conflict (store_id, text_norm) do update
    set hits = public.chat_misses.hits + 1,
        last_seen = now();
end;
$$;

revoke all on function public.record_chat_miss(text) from public, anon;
grant execute on function public.record_chat_miss(text) to authenticated;

notify pgrst, 'reload schema';
