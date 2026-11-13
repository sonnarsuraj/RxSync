-- A login that can only READ, for the daily data checks (scripts/check-integrity.cjs, scripts/db-status.cjs).
-- NOT a migration (kept out of supabase/migrations on purpose): run it once by hand in the Supabase SQL editor.
-- Replace the password, then build the pooler connection string for rx_readonly and store it as the GitHub secret
-- INTEGRITY_DB_URL.
--
-- IMPORTANT - row level security: the checks must see every store's rows. A plain role is subject to RLS and would see
-- NOTHING (and then report "all clean"). The integrity script refuses to run if it can see no stores, so that failure is
-- loud, but you still need this role to bypass RLS. Whether your Supabase plan lets you grant BYPASSRLS is not something
-- I could verify; if the next statement is refused, ask Supabase support or use a different read-only approach.

create role rx_readonly login password 'REPLACE-WITH-A-LONG-RANDOM-PASSWORD' nosuperuser nocreatedb nocreaterole bypassrls;
alter role rx_readonly set default_transaction_read_only = on;

grant usage on schema public to rx_readonly;
grant select on all tables in schema public to rx_readonly;
alter default privileges in schema public grant select on tables to rx_readonly;

grant usage on schema supabase_migrations to rx_readonly;
grant select on supabase_migrations.schema_migrations to rx_readonly;
