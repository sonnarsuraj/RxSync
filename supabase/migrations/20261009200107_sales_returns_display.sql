-- How a bill's printed/shared invoice shows its returns — the store owner's
-- choice, asked after each return and switchable on the invoice page:
--   'clean'  — print the bill as it stands now: only the items the customer
--              kept, recalculated totals/GST, no return marks (default)
--   'marked' — print the original lines with returns marked, LESS RETURNS
--              and NET AMOUNT
-- Display only: the bill's stored figures, the credit notes and every report
-- are unaffected. Not a money column, so sales_guard_money_columns leaves it
-- alone; the sales_update RLS policy (owner/pharmacist/accountant) governs it.
alter table public.sales
  add column if not exists returns_display text not null default 'clean'
    constraint sales_returns_display_check check (returns_display in ('clean', 'marked'));
