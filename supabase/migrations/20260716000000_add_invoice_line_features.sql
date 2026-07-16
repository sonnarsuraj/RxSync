-- Add MRP, discount, and free quantities to billing and purchasing

-- 1. medicine_batches: Add MRP
ALTER TABLE medicine_batches 
ADD COLUMN IF NOT EXISTS mrp numeric(10,2) NOT NULL DEFAULT 0;

-- 2. purchase_items: Add new tracking columns and update line_total
ALTER TABLE purchase_items
ADD COLUMN IF NOT EXISTS mrp numeric(10,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS scheme_percent numeric(5,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS free_quantity integer NOT NULL DEFAULT 0;

ALTER TABLE purchase_items DROP COLUMN line_total;
ALTER TABLE purchase_items ADD COLUMN line_total numeric(12,2) generated always as (quantity * unit_cost * (1 - discount_percent / 100)) stored;

-- 3. sale_items: Add new tracking columns and update line_total
ALTER TABLE sale_items
ADD COLUMN IF NOT EXISTS mrp numeric(10,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS free_quantity integer NOT NULL DEFAULT 0;

ALTER TABLE sale_items DROP COLUMN line_total;
ALTER TABLE sale_items ADD COLUMN line_total numeric(12,2) generated always as (quantity * unit_price * (1 - discount_percent / 100)) stored;
