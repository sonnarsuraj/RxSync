-- Rack / shelf location of a medicine ("A3", "Shelf 2", "Fridge"): where to find it on the shop floor.
-- One place per medicine (its batches sit together), set in the medicine form or by Excel import, and shown while
-- billing so the person at the counter can fetch the pack without hunting.
alter table public.medicines add column if not exists rack_location text;

alter table public.medicines drop constraint if exists medicines_rack_location_len;
alter table public.medicines
  add constraint medicines_rack_location_len check (rack_location is null or (char_length(rack_location) between 1 and 40));

-- Searching inventory by rack ("A3" lists everything on that rack).
create index if not exists medicines_store_rack_idx on public.medicines (store_id, rack_location) where rack_location is not null;
