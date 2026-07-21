-- Stockist Phase 2: ad-hoc stock adjustments ("Stock Issue" — add/delete
-- stock) not tied to a sale or purchase. E.g. opening stock, damaged/expired/
-- lost writeoffs, or a manual correction.

create type stock_adjustment_reason as enum (
  'opening_stock',
  'damaged',
  'expired',
  'lost',
  'found',
  'correction',
  'other'
);

create table stock_adjustments (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  medicine_id bigint not null references medicines (id) on delete restrict,
  batch_id bigint not null references medicine_batches (id) on delete restrict,
  -- positive = stock added, negative = stock removed.
  quantity_delta integer not null,
  reason stock_adjustment_reason not null,
  note text,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint stock_adjustments_delta_nonzero check (quantity_delta <> 0)
);

create index stock_adjustments_store_id_idx on stock_adjustments (store_id);
create index stock_adjustments_medicine_id_idx on stock_adjustments (medicine_id);
create index stock_adjustments_batch_id_idx on stock_adjustments (batch_id);

alter table stock_adjustments enable row level security;

create policy stock_adjustments_platform_admin_all on stock_adjustments
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy stock_adjustments_select_same_store on stock_adjustments
  for select to authenticated
  using (store_id = (select private.current_store_id()));

-- No direct-insert policy: every row is written by the SECURITY DEFINER
-- public.adjust_stock RPC below, which enforces can_edit_inventory itself
-- (same reasoning as sale_items/purchase_items — the RPC is the only path).

create or replace function public.adjust_stock(
  p_store_id bigint,
  p_medicine_id bigint,
  p_quantity_delta integer,
  p_reason stock_adjustment_reason,
  p_batch_id bigint default null,
  p_note text default null,
  p_batch_no text default null,
  p_expiry_date date default null,
  p_mrp numeric default 0,
  p_purchase_price numeric default 0
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_medicine_exists boolean;
  v_batch_id bigint;
  v_batch_qty integer;
  v_adjustment_id bigint;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to adjust stock for this store';
  end if;

  if not (select private.can_edit_inventory()) then
    raise exception 'not authorized to adjust stock';
  end if;

  if p_quantity_delta = 0 then
    raise exception 'quantity delta cannot be zero';
  end if;

  select exists(
    select 1 from public.medicines where id = p_medicine_id and store_id = p_store_id
  ) into v_medicine_exists;

  if not v_medicine_exists then
    raise exception 'medicine % not found for this store', p_medicine_id;
  end if;

  if p_batch_id is not null then
    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = p_batch_id and medicine_id = p_medicine_id and store_id = p_store_id
    for update;

    if v_batch_qty is null then
      raise exception 'batch % not found for medicine %', p_batch_id, p_medicine_id;
    end if;

    if v_batch_qty + p_quantity_delta < 0 then
      raise exception 'insufficient stock in batch %: have %, adjustment would need %',
        p_batch_id, v_batch_qty, -p_quantity_delta;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand + p_quantity_delta
    where id = p_batch_id;

    v_batch_id := p_batch_id;
  else
    -- No existing batch specified — only valid for adding stock (e.g.
    -- opening_stock), and requires enough detail to create one.
    if p_quantity_delta < 0 then
      raise exception 'cannot remove stock without specifying an existing batch';
    end if;
    if p_batch_no is null or p_expiry_date is null then
      raise exception 'batch number and expiry date are required to create a new batch';
    end if;

    select id into v_batch_id
    from public.medicine_batches
    where medicine_id = p_medicine_id and batch_no = p_batch_no
    for update;

    if v_batch_id is not null then
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + p_quantity_delta
      where id = v_batch_id;
    else
      insert into public.medicine_batches (
        store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, purchase_price, mrp
      ) values (
        p_store_id, p_medicine_id, p_batch_no, p_expiry_date, p_quantity_delta, p_purchase_price, p_mrp
      ) returning id into v_batch_id;
    end if;
  end if;

  insert into public.stock_adjustments (
    store_id, medicine_id, batch_id, quantity_delta, reason, note, created_by
  ) values (
    p_store_id, p_medicine_id, v_batch_id, p_quantity_delta, p_reason, p_note, (select auth.uid())
  ) returning id into v_adjustment_id;

  return v_adjustment_id;
end;
$$;
