-- Hardening after review (additive only):
--  1. anon never needs the orders tables.
--  2. Links on shortbook / purchase orders must point at rows of the SAME store (RLS only checks store_id).
--  3. created_by cannot be rewritten on update (who recorded a row stays true).

revoke all on public.shortbook_entries, public.purchase_orders, public.purchase_order_items from anon;

create or replace function private.guard_orders_links()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if tg_table_name = 'shortbook_entries' then
    if new.medicine_id is not null
       and not exists (select 1 from public.medicines m where m.id = new.medicine_id and m.store_id = new.store_id) then
      raise exception 'medicine does not belong to this store';
    end if;
    if new.customer_id is not null
       and not exists (select 1 from public.customers c where c.id = new.customer_id and c.store_id = new.store_id) then
      raise exception 'customer does not belong to this store';
    end if;
  elsif tg_table_name = 'purchase_orders' then
    if new.supplier_id is not null
       and not exists (select 1 from public.suppliers s where s.id = new.supplier_id and s.store_id = new.store_id) then
      raise exception 'supplier does not belong to this store';
    end if;
  elsif tg_table_name = 'purchase_order_items' then
    if new.medicine_id is not null
       and not exists (select 1 from public.medicines m where m.id = new.medicine_id and m.store_id = new.store_id) then
      raise exception 'medicine does not belong to this store';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_orders_links() from public, anon, authenticated;

drop trigger if exists shortbook_entries_guard_links on public.shortbook_entries;
create trigger shortbook_entries_guard_links
  before insert or update of medicine_id, customer_id, store_id on public.shortbook_entries
  for each row execute function private.guard_orders_links();

drop trigger if exists purchase_orders_guard_links on public.purchase_orders;
create trigger purchase_orders_guard_links
  before insert or update of supplier_id, store_id on public.purchase_orders
  for each row execute function private.guard_orders_links();

drop trigger if exists purchase_order_items_guard_links on public.purchase_order_items;
create trigger purchase_order_items_guard_links
  before insert or update of medicine_id, store_id on public.purchase_order_items
  for each row execute function private.guard_orders_links();

create or replace function private.keep_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Only for signed-in users; system updates (e.g. ON DELETE SET NULL when an account is removed) pass through.
  if (select auth.uid()) is not null then
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;
revoke all on function private.keep_created_by() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['customer_promises', 'health_service_log', 'pharmacist_duty_log', 'store_licences', 'fridge_temperature_log', 'disposal_register', 'shortbook_entries', 'purchase_orders', 'post_dated_cheques', 'cash_book_days']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_keep_created_by', t);
      execute format('create trigger %I before update on public.%I for each row execute function private.keep_created_by()', t || '_keep_created_by', t);
    end if;
  end loop;
end $$;
