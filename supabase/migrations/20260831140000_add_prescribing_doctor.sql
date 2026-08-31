-- Add Prescribing Doctor & MCI Registration Number columns to public.sales
alter table public.sales
  add column if not exists doctor_name text,
  add column if not exists doctor_reg_no text;

-- Index for doctor prescription analytics
create index if not exists idx_sales_doctor_name on public.sales (store_id, doctor_name)
  where doctor_name is not null;
