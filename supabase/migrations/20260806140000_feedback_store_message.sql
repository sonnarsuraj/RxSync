-- Two-way channel on feedback tickets: admin_notes stays internal-only
-- (never selected in the store-facing query), store_message is a reply the
-- admin deliberately writes FOR the submitting store to see.
alter table feedback add column store_message text;
