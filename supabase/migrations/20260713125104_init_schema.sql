-- RxSync core schema: multi-tenant pharmacy management.
-- Tenant isolation model: every store-scoped table carries a store_id,
-- enforced by RLS policies added in 20260713125109_security_helpers_and_rls.sql.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type user_role as enum (
  'platform_admin',
  'owner',
  'pharmacist',
  'accountant',
  'staff'
);

create type payment_mode as enum (
  'cash',
  'card',
  'upi',
  'credit'
);

create type sale_status as enum (
  'completed',
  'cancelled',
  'returned'
);

create type credit_transaction_type as enum (
  'sale_credit',
  'payment',
  'adjustment'
);

-- ---------------------------------------------------------------------------
-- Tenancy: stores & profiles
-- ---------------------------------------------------------------------------

create table stores (
  id bigint generated always as identity primary key,
  name text not null,
  gstin text,
  address text,
  phone text,
  plan text not null default 'free',
  subscription_status text not null default 'active',
  is_active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table stores is 'One row per tenant (pharmacy). plan/subscription_status are placeholders for future billing.';

-- profiles.id mirrors auth.users.id (1:1), so it stays uuid rather than identity.
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  store_id bigint references stores (id) on delete cascade,
  role user_role not null,
  full_name text not null,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_platform_admin_has_no_store
    check (
      (role = 'platform_admin' and store_id is null)
      or (role <> 'platform_admin' and store_id is not null)
    )
);

comment on table profiles is 'Extends auth.users with app role + tenant assignment. platform_admin rows have store_id null.';

create index profiles_store_id_idx on profiles (store_id);

-- ---------------------------------------------------------------------------
-- Store master data: suppliers, customers
-- ---------------------------------------------------------------------------

create table suppliers (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  name text not null,
  contact_person text,
  phone text,
  gst_no text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index suppliers_store_id_idx on suppliers (store_id);

create table customers (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  name text not null,
  phone text,
  address text,
  -- Maintained by trigger (see triggers_and_functions migration) from
  -- customer_credit_transactions; never written to directly by the app.
  credit_balance numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customers_store_id_idx on customers (store_id);

-- ---------------------------------------------------------------------------
-- Catalog: medicines & batches
--
-- medicines = catalog/master data (one row per SKU per store).
-- medicine_batches = physical stock, one row per received batch, so a
-- medicine can have several batches in stock with different expiry dates
-- (needed for accurate expiry alerts and FEFO dispensing).
--
-- stock is always tracked in base units (e.g. individual tablets), never
-- packs, so loose/sub-unit selling is just "quantity < pack_size" — no
-- separate code path.
-- ---------------------------------------------------------------------------

create table medicines (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  name text not null,
  generic_name text,
  company text,
  category text,
  hsn_code text,
  gst_percent numeric(5, 2) not null default 0,
  pack_size integer not null default 1,
  unit_label text not null default 'unit',
  selling_price numeric(10, 2) not null,
  barcode text,
  reorder_level integer not null default 0,
  prescription_required boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint medicines_pack_size_positive check (pack_size > 0),
  constraint medicines_selling_price_non_negative check (selling_price >= 0),
  constraint medicines_reorder_level_non_negative check (reorder_level >= 0)
);

create index medicines_store_id_idx on medicines (store_id);
create unique index medicines_store_barcode_key
  on medicines (store_id, barcode)
  where barcode is not null;

create table medicine_batches (
  id bigint generated always as identity primary key,
  -- Denormalized from medicines.store_id: lets RLS policies filter this
  -- table directly on store_id without joining to medicines.
  store_id bigint not null references stores (id) on delete cascade,
  medicine_id bigint not null references medicines (id) on delete cascade,
  batch_no text not null,
  expiry_date date not null,
  quantity_on_hand integer not null default 0,
  purchase_price numeric(10, 2) not null,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint medicine_batches_quantity_non_negative check (quantity_on_hand >= 0)
);

create unique index medicine_batches_medicine_batch_key
  on medicine_batches (medicine_id, batch_no);
create index medicine_batches_store_id_idx on medicine_batches (store_id);
create index medicine_batches_medicine_id_idx on medicine_batches (medicine_id);
create index medicine_batches_expiry_date_idx on medicine_batches (expiry_date);

-- ---------------------------------------------------------------------------
-- Purchases (stock in)
-- ---------------------------------------------------------------------------

create table purchases (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  supplier_id bigint not null references suppliers (id) on delete restrict,
  invoice_number text,
  purchase_date date not null default current_date,
  total numeric(12, 2) not null default 0,
  user_id uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index purchases_store_id_idx on purchases (store_id);
create index purchases_supplier_id_idx on purchases (supplier_id);
create index purchases_user_id_idx on purchases (user_id);

create table purchase_items (
  id bigint generated always as identity primary key,
  purchase_id bigint not null references purchases (id) on delete cascade,
  medicine_id bigint not null references medicines (id) on delete restrict,
  batch_id bigint references medicine_batches (id) on delete set null,
  quantity integer not null,
  unit_cost numeric(10, 2) not null,
  line_total numeric(12, 2) generated always as (quantity * unit_cost) stored,
  created_at timestamptz not null default now(),
  constraint purchase_items_quantity_positive check (quantity > 0)
);

create index purchase_items_purchase_id_idx on purchase_items (purchase_id);
create index purchase_items_medicine_id_idx on purchase_items (medicine_id);
create index purchase_items_batch_id_idx on purchase_items (batch_id);

-- ---------------------------------------------------------------------------
-- Sales (stock out / billing)
-- ---------------------------------------------------------------------------

create table sales (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  sale_number text not null,
  sale_date timestamptz not null default now(),
  customer_id bigint references customers (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete restrict,
  subtotal numeric(12, 2) not null default 0,
  discount_amount numeric(12, 2) not null default 0,
  cgst_amount numeric(12, 2) not null default 0,
  sgst_amount numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  payment_mode payment_mode not null default 'cash',
  amount_paid numeric(12, 2) not null default 0,
  status sale_status not null default 'completed',
  -- Schedule H/H1/X compliance: staff note and/or an uploaded image
  -- (Supabase Storage object path) captured when a flagged medicine is sold.
  prescription_note text,
  prescription_image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index sales_store_sale_number_key on sales (store_id, sale_number);
create index sales_store_id_idx on sales (store_id);
create index sales_customer_id_idx on sales (customer_id);
create index sales_user_id_idx on sales (user_id);
create index sales_sale_date_idx on sales (sale_date);

create table sale_items (
  id bigint generated always as identity primary key,
  sale_id bigint not null references sales (id) on delete cascade,
  medicine_id bigint not null references medicines (id) on delete restrict,
  batch_id bigint not null references medicine_batches (id) on delete restrict,
  quantity integer not null,
  unit_price numeric(10, 2) not null,
  gst_percent numeric(5, 2) not null default 0,
  line_total numeric(12, 2) generated always as (quantity * unit_price) stored,
  created_at timestamptz not null default now(),
  constraint sale_items_quantity_positive check (quantity > 0)
);

create index sale_items_sale_id_idx on sale_items (sale_id);
create index sale_items_medicine_id_idx on sale_items (medicine_id);
create index sale_items_batch_id_idx on sale_items (batch_id);

-- ---------------------------------------------------------------------------
-- Customer credit ledger ("udhaar")
-- ---------------------------------------------------------------------------

create table customer_credit_transactions (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  customer_id bigint not null references customers (id) on delete cascade,
  sale_id bigint references sales (id) on delete set null,
  type credit_transaction_type not null,
  -- Positive = balance owed increases (a credit sale).
  -- Negative = balance owed decreases (a payment received).
  amount numeric(12, 2) not null,
  note text,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index customer_credit_transactions_store_id_idx
  on customer_credit_transactions (store_id);
create index customer_credit_transactions_customer_id_idx
  on customer_credit_transactions (customer_id);
create index customer_credit_transactions_sale_id_idx
  on customer_credit_transactions (sale_id);
