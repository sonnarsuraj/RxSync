-- Composite indexes for the app's hottest query patterns, all of which
-- currently rely on single-column indexes (store_id alone, or a date/status
-- column alone) and would need a bitmap-AND + separate sort instead of a
-- single ordered index scan. Fine at today's pilot data volumes; this is
-- ahead-of-need, not a fix for an observed slow query.
--
-- Every index below was checked against a real query in the codebase before
-- being added here — see the comment on each. One candidate from the
-- original proposal (a sale_items(sale_id, medicine_id) composite) was
-- deliberately dropped: every real query on sale_items filters by sale_id
-- alone (fetch a sale's line items) or medicine_id alone (velocity/reorder
-- lookups), never both together, so the existing single-column indexes
-- (sale_items_sale_id_idx, sale_items_medicine_id_idx) already cover it —
-- adding the composite would be pure write-overhead with no matching query.

-- Billing's FEFO batch pick (billing-client.tsx addMedicineToCart, runs on
-- EVERY "add to cart" click — the single highest-frequency query in the
-- app): medicine_batches WHERE medicine_id = ? AND quantity_on_hand > 0 AND
-- expiry_date >= today ORDER BY expiry_date ASC LIMIT 1, with RLS adding an
-- implicit store_id = current_store_id() predicate underneath.
create index if not exists idx_medicine_batches_fefo
  on medicine_batches (store_id, medicine_id, expiry_date asc)
  where quantity_on_hand > 0;

-- Sales filtered/ordered by store_id + sale_date, always alongside
-- status = 'completed': dashboard/page.tsx (today's sales, last-7-days
-- chart), reports/page.tsx (recent sales, sale-items breakdown join),
-- admin analytics-charts.tsx.
create index if not exists idx_sales_store_date_status
  on sales (store_id, sale_date desc)
  where status = 'completed';

-- Purchases list + reports/page.tsx's purchasesInRangeQuery both filter
-- store_id and a purchase_date range/order; only a bare store_id index
-- exists today.
create index if not exists idx_purchases_store_date
  on purchases (store_id, purchase_date desc);

-- Customer detail page's merged Bills+Udhaar ledger and the Ledger/Daily
-- Collection reports all read a single customer's/supplier's transaction
-- history ordered newest-first.
create index if not exists idx_cust_credit_trans_cust_date
  on customer_credit_transactions (customer_id, created_at desc);

create index if not exists idx_supp_payable_trans_supp_date
  on supplier_payable_transactions (supplier_id, created_at desc);
