-- Two-factor auth (TOTP MFA) is being removed from the app entirely — replaced by
-- Firebase Google Auth. Drop the recovery-codes table this feature owned; nothing
-- else in the public schema referenced it.
drop table if exists public.mfa_recovery_codes;
