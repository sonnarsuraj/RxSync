-- MFA recovery codes: a lost-authenticator escape hatch. Without this, a user who
-- loses their TOTP device has no way back into their account short of manual DB
-- intervention (flagged as a known gap when MFA first shipped today).
--
-- One-time-use codes, stored hashed (never plaintext) — shown to the user exactly
-- once, at generation time, same convention as GitHub/Google recovery codes.
create table if not exists public.mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_mfa_recovery_codes_user_unused
  on public.mfa_recovery_codes (user_id)
  where used_at is null;

alter table public.mfa_recovery_codes enable row level security;

-- No direct client access at all, from any role — every read/write goes through
-- the server actions in mfa.ts using the service-role key, same lockdown pattern
-- as login_attempts.
create policy mfa_recovery_codes_no_direct_access on public.mfa_recovery_codes
  for all
  to public
  using (false);
