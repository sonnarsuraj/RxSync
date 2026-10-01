-- Customer Details Editability requirement: GST Number and FSSAI Number
-- didn't exist on customers at all (only name/phone/address/area/credit_limit
-- did) — needed for B2B customers (other stores, hospitals, institutions)
-- who require these on record. Plain optional text, same treatment as
-- `address`/`area` — no format validation, since GSTIN/FSSAI formats vary
-- enough in the wild that a strict check would reject legitimate entries.
-- No RLS change needed: the store-scoped update policy on customers
-- (originally customers_update_same_store from 20260713125109, replaced by
-- customers_update in 20260713130839) is column-agnostic, so it already
-- covers these two new columns.
alter table customers add column gst_number text;
alter table customers add column fssai_number text;
