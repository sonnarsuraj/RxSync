-- Idempotency key for checkout. If the network drops after the server saved a sale but before
-- the response reached the counter, the cashier presses "Complete sale" again; with the same
-- client_request_id the server returns the existing sale instead of billing (and deducting
-- stock) a second time. Nullable: older sales and other creation paths have none.
alter table public.sales add column if not exists client_request_id uuid;

create unique index if not exists sales_store_client_request_id_key
  on public.sales (store_id, client_request_id)
  where client_request_id is not null;
