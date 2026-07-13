-- Defense in depth: every tenant-scoped table's store_id now defaults to
-- the calling user's own store (private.current_store_id()) if the
-- application doesn't supply one explicitly. Without this, an INSERT that
-- forgets to set store_id lands as NULL, which the RLS insert policies
-- correctly reject (NULL <> current_store_id()) — but the failure surfaces
-- as an opaque "could not save" error instead of the real problem. This
-- makes the common case (insert scoped to my own store) work by default
-- and removes an entire class of silent-mistake bugs, in application code
-- written now or later, without weakening RLS at all.

alter table suppliers alter column store_id set default private.current_store_id();
alter table customers alter column store_id set default private.current_store_id();
alter table medicines alter column store_id set default private.current_store_id();
alter table medicine_batches alter column store_id set default private.current_store_id();
alter table purchases alter column store_id set default private.current_store_id();
alter table sales alter column store_id set default private.current_store_id();
alter table customer_credit_transactions alter column store_id set default private.current_store_id();
