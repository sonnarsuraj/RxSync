-- Which version of the Terms and Privacy Policy each login accepted, and when.
-- Additive only: two nullable columns.
alter table public.profiles
  add column if not exists terms_accepted_version text,
  add column if not exists terms_accepted_at timestamptz;

-- Owners who already exist signed up under the old line "By creating an account, you agree to our Terms and Privacy
-- Policy", so they are not interrupted. They are recorded at the version in force then (2026-08-06), dated from when
-- the account was created. Staff and any account created from now on without a ticked box have no record and are asked
-- once at their next sign-in.
update public.profiles
set terms_accepted_version = '2026-08-06',
    terms_accepted_at = created_at
where role = 'owner'
  and terms_accepted_version is null
  -- The billing guard on profiles refuses writes for a store whose trial or plan has lapsed, and it is not bypassed
  -- here. Owners of lapsed stores are left without a record and are asked once when they next sign in.
  and coalesce((select private.store_in_good_standing(store_id)), false);
