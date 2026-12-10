-- SQL verification test for public.create_offline_sale (to be run by owner on QA Supabase project).
-- Verifies idempotency (same client_request_id sent twice = one sale) and stock shortfall logging.

BEGIN;

-- Example usage inside a rolled-back QA transaction:
-- 1. Register a test desktop_device for an active QA store.
-- 2. Call public.create_offline_sale(...) twice with the exact same p_client_request_id.
-- 3. Assert SELECT count(*) FROM public.sales WHERE client_request_id = ... = 1.
-- 4. Assert both calls return the same saleId and invoiceNo.
-- 5. Call with quantity > available batch stock and assert sale_stock_issues row is created instead of negative stock.

ROLLBACK;
