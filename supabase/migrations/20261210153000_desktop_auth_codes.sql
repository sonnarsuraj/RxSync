-- One-time desktop Google sign-in codes (exchanged via rxsync://auth deep link).
-- Written in Phase 2; NOT applied to production yet.

CREATE TABLE IF NOT EXISTS public.desktop_auth_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  state text NOT NULL,
  id_token text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS desktop_auth_codes_expires_at_idx
  ON public.desktop_auth_codes (expires_at);

ALTER TABLE public.desktop_auth_codes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.desktop_auth_codes FROM PUBLIC, anon, authenticated;
