-- "Deactivating a medicine that still has stock is blocked" lived only in deactivateMedicine() (app code), so a direct
-- update and the bulk "Deactivate" tool could strand stock that then vanishes from billing. Now:
--  1. a trigger refuses to flip medicines.is_active true -> false while any batch has quantity_on_hand > 0;
--  2. bulk_update_medicines('deactivate') skips such medicines (instead of failing the whole selection) and reports
--     them as skipped_with_stock. Everything else in the function is identical to 20261001162417.
-- merge_medicines is unaffected: it deletes the source row (after moving its batches) rather than deactivating it.

create or replace function private.block_deactivating_stocked_medicine()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_active and not new.is_active and exists (
    select 1 from public.medicine_batches b
    where b.medicine_id = new.id and b.quantity_on_hand > 0
  ) then
    raise exception 'medicine % still has stock on hand — bring it to zero before deactivating', new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.block_deactivating_stocked_medicine() from public, anon, authenticated;

drop trigger if exists medicines_block_deactivate_with_stock on public.medicines;
create trigger medicines_block_deactivate_with_stock
  before update of is_active on public.medicines
  for each row execute function private.block_deactivating_stocked_medicine();

create or replace function public.bulk_update_medicines(
  p_ids bigint[],
  p_action text,
  p_value numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_updated integer := 0;
  v_capped integer := 0;
  v_skipped integer := 0;
  v_med record;
  v_new_price numeric(10, 2);
  v_cap numeric(10, 2);
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or not (select private.can_edit_inventory()) then
    raise exception 'only an owner or pharmacist can bulk-edit medicines';
  end if;

  if p_ids is null or array_length(p_ids, 1) is null or array_length(p_ids, 1) > 500 then
    raise exception 'select between 1 and 500 medicines';
  end if;

  if p_action = 'deactivate' then
    -- Medicines with stock on hand stay active (their stock would vanish from billing); count them as skipped.
    update public.medicines m set is_active = false
    where m.id = any(p_ids) and m.store_id = v_caller_store_id and m.is_active
      and not exists (
        select 1 from public.medicine_batches b
        where b.medicine_id = m.id and b.quantity_on_hand > 0
      );
    get diagnostics v_updated = row_count;
    select count(*) into v_skipped
    from public.medicines m
    where m.id = any(p_ids) and m.store_id = v_caller_store_id and m.is_active;

  elsif p_action = 'gst' then
    if p_value is null or p_value not in (0, 5, 18) then
      raise exception 'gst must be 0, 5 or 18';
    end if;
    update public.medicines set gst_percent = p_value
    where id = any(p_ids) and store_id = v_caller_store_id;
    get diagnostics v_updated = row_count;

  elsif p_action = 'price_percent' then
    if p_value is null or p_value < -90 or p_value > 200 or p_value = 0 then
      raise exception 'price change must be between -90%% and 200%%';
    end if;
    for v_med in
      select id, selling_price from public.medicines
      where id = any(p_ids) and store_id = v_caller_store_id
      for update
    loop
      v_new_price := round(v_med.selling_price * (1 + p_value / 100), 2);
      select min(mrp) into v_cap
      from public.medicine_batches
      where medicine_id = v_med.id and quantity_on_hand > 0 and mrp > 0;
      if v_cap is not null and v_new_price > v_cap then
        v_new_price := v_cap;
        v_capped := v_capped + 1;
      end if;
      update public.medicines set selling_price = v_new_price where id = v_med.id;
      v_updated := v_updated + 1;
    end loop;

  else
    raise exception 'unknown bulk action %', p_action;
  end if;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_caller_store_id, 'medicine.bulk_' || p_action, null,
    jsonb_build_object('ids', to_jsonb(p_ids), 'value', p_value, 'updated', v_updated, 'capped', v_capped, 'skipped_with_stock', v_skipped)
  );

  return jsonb_build_object('updated', v_updated, 'capped', v_capped, 'skipped_with_stock', v_skipped);
end;
$$;
revoke all on function public.bulk_update_medicines(bigint[], text, numeric) from public, anon;
grant execute on function public.bulk_update_medicines(bigint[], text, numeric) to authenticated;
