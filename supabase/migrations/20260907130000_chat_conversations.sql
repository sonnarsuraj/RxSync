-- Server-side persistence for the in-app AI chatbot widget (src/components/chat-widget.tsx).
-- One row per user: the whole conversation is stored as a single UIMessage[] JSONB array and
-- overwritten after each turn (mirrors the AI SDK's own recommended basic persistence pattern —
-- see node_modules/ai/docs/04-ai-sdk-ui/03-chatbot-message-persistence.mdx). A user's assistant
-- conversation is private to them, not shared with the rest of their store's staff, so this is
-- keyed and RLS-scoped by auth.uid() directly rather than store_id.
create table public.chat_conversations (
  user_id uuid primary key references auth.users (id) on delete cascade,
  store_id bigint references public.stores (id) on delete set null,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.chat_conversations enable row level security;

create policy chat_conversations_own_row on public.chat_conversations
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
