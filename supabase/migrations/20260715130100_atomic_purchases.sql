-- Atomically manages purchase operations to prevent stock corruption

create or replace function public.create_purchase(
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date,
  p_items jsonb,
  p_total numeric
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_purchase_id bigint;
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_no text;
  v_expiry_date date;
  v_quantity int;
  v_unit_cost numeric(10,2);
  v_batch_id bigint;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  insert into public.purchases (
    store_id, supplier_id, invoice_number, purchase_date, total, user_id
  ) values (
    p_store_id, p_supplier_id, p_invoice_number, p_purchase_date, p_total, (select auth.uid())
  )
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicineId')::bigint;
    v_batch_no := v_item ->> 'batchNo';
    v_expiry_date := (v_item ->> 'expiryDate')::date;
    v_quantity := (v_item ->> 'quantity')::integer;
    v_unit_cost := (v_item ->> 'unitCost')::numeric;

    select id into v_batch_id
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_quantity,
          purchase_price = v_unit_cost,
          expiry_date = v_expiry_date
      where id = v_batch_id;
    else
      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_quantity, v_unit_cost
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, unit_cost
    ) values (
      v_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_unit_cost
    );
  end loop;

  return v_purchase_id;
end;
$$;


create or replace function public.reverse_purchase_stock(
  p_purchase_id bigint
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
  v_batch_qty int;
begin
  for v_item in 
    select pi.batch_id, pi.quantity, m.name as medicine_name
    from public.purchase_items pi
    join public.medicines m on pi.medicine_id = m.id
    where pi.purchase_id = p_purchase_id
  loop
    if v_item.batch_id is not null then
      select quantity_on_hand into v_batch_qty
      from public.medicine_batches
      where id = v_item.batch_id
      for update;

      if v_batch_qty < v_item.quantity then
        raise exception 'stockAlreadySold:%', v_item.medicine_name;
      end if;

      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand - v_item.quantity
      where id = v_item.batch_id;
    end if;
  end loop;
end;
$$;


create or replace function public.update_purchase(
  p_purchase_id bigint,
  p_store_id bigint,
  p_supplier_id bigint,
  p_invoice_number text,
  p_purchase_date date,
  p_items jsonb,
  p_total numeric
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_item jsonb;
  v_medicine_id bigint;
  v_batch_no text;
  v_expiry_date date;
  v_quantity int;
  v_unit_cost numeric(10,2);
  v_batch_id bigint;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  -- 1. Reverse old stock
  perform public.reverse_purchase_stock(p_purchase_id);

  -- 2. Delete old items
  delete from public.purchase_items where purchase_id = p_purchase_id;

  -- 3. Update purchase header
  update public.purchases
  set supplier_id = p_supplier_id,
      invoice_number = p_invoice_number,
      purchase_date = p_purchase_date,
      total = p_total
  where id = p_purchase_id and store_id = p_store_id;

  -- 4. Re-apply items
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_medicine_id := (v_item ->> 'medicineId')::bigint;
    v_batch_no := v_item ->> 'batchNo';
    v_expiry_date := (v_item ->> 'expiryDate')::date;
    v_quantity := (v_item ->> 'quantity')::integer;
    v_unit_cost := (v_item ->> 'unitCost')::numeric;

    select id into v_batch_id
    from public.medicine_batches
    where medicine_id = v_medicine_id and batch_no = v_batch_no
    for update;

    if v_batch_id is not null then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_quantity,
          purchase_price = v_unit_cost,
          expiry_date = v_expiry_date
      where id = v_batch_id;
    else
      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price
      ) values (
        p_store_id, v_medicine_id, v_batch_no, v_expiry_date, v_quantity, v_unit_cost
      ) returning id into v_batch_id;
    end if;

    insert into public.purchase_items (
      purchase_id, medicine_id, batch_id, quantity, unit_cost
    ) values (
      p_purchase_id, v_medicine_id, v_batch_id, v_quantity, v_unit_cost
    );
  end loop;

end;
$$;


create or replace function public.delete_purchase(
  p_purchase_id bigint,
  p_store_id bigint
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to purchase for this store';
  end if;

  perform public.reverse_purchase_stock(p_purchase_id);
  delete from public.purchases where id = p_purchase_id and store_id = p_store_id;
end;
$$;
