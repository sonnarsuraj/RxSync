-- Last hole from the 2026-10-09 money/stock audit: adjust_stock accepted a
-- +2,000,000,000 unit adjustment (recorded and audited, but no pharmacy count
-- is that size, and it wrecks stock values). Ceilings far above real use --
-- live maxima when written: adjustment 25, batch stock 450, purchase line 500,
-- sale line 120 -- so no existing row is affected.

alter table public.stock_adjustments
  add constraint stock_adjustments_delta_ceiling check (abs(quantity_delta) <= 100000);

alter table public.medicine_batches
  add constraint medicine_batches_quantity_ceiling check (quantity_on_hand <= 1000000);

alter table public.purchase_items
  add constraint purchase_items_quantity_ceiling check (quantity + free_quantity <= 100000);

alter table public.sale_items
  add constraint sale_items_quantity_ceiling check (quantity + free_quantity <= 100000);
