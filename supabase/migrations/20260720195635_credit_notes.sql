-- Stockist Phase 3: Credit Notes — sale returns (customer returns goods) and
-- purchase returns (shop returns goods to a stockist, e.g. near-expiry
-- stock). Both mirror the same shape: a header + line items, adding/removing
-- stock, and crediting the relevant ledger.
--
-- Design notes:
-- - The original sale/purchase document is NEVER modified — a return is a
--   separate document that references it, matching how GST credit notes
--   actually work (the original tax invoice stays as issued; the credit
--   note is its own document). This also sidesteps the pre/post
--   2026-07-16 inclusive-vs-exclusive pricing ambiguity on old sales (see
--   brain.md) — we just read whatever unit_price/gst_percent/discount_percent
--   was snapshotted on the original line and compute this return's own
--   value from it, without needing to know or care which formula produced it.
-- - Reuses the existing 'adjustment' ledger type (both customer_credit_transactions
--   and supplier_payable_transactions already have it) rather than adding a
--   new enum value — ALTER TYPE ... ADD VALUE has transactional-visibility
--   restrictions that are easy to trip over, and the dedicated
--   sale_returns/purchase_returns tables are already the real audit trail
--   for "what got returned and why"; the ledger entry only needs to be the
--   resulting balance adjustment.
-- - Refund/credit per line is proportional: (returned qty / total dispensed
--   qty including free units) × the line's paid value. Free units carry no
--   monetary value by design (they're never multiplied into the price), so
--   this correctly gives partial credit without over- or under-crediting.

create table sale_returns (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  sale_id bigint not null references sales (id) on delete restrict,
  return_number text not null,
  return_date timestamptz not null default now(),
  total_refund numeric(12, 2) not null default 0,
  reason text,
  user_id uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create unique index sale_returns_store_return_number_key on sale_returns (store_id, return_number);
create index sale_returns_store_id_idx on sale_returns (store_id);
create index sale_returns_sale_id_idx on sale_returns (sale_id);

create table sale_return_items (
  id bigint generated always as identity primary key,
  sale_return_id bigint not null references sale_returns (id) on delete cascade,
  sale_item_id bigint not null references sale_items (id) on delete restrict,
  medicine_id bigint not null references medicines (id) on delete restrict,
  batch_id bigint not null references medicine_batches (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  refund_amount numeric(12, 2) not null
);

create index sale_return_items_sale_return_id_idx on sale_return_items (sale_return_id);
create index sale_return_items_sale_item_id_idx on sale_return_items (sale_item_id);

alter table sale_returns enable row level security;
alter table sale_return_items enable row level security;

create policy sale_returns_platform_admin_all on sale_returns
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy sale_returns_select_same_store on sale_returns
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy sale_return_items_platform_admin_all on sale_return_items
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy sale_return_items_select_same_store on sale_return_items
  for select to authenticated
  using (
    exists (
      select 1 from sale_returns sr
      where sr.id = sale_return_items.sale_return_id
        and sr.store_id = (select private.current_store_id())
    )
  );

-- No direct-insert policy on either table: public.create_sale_return
-- (SECURITY DEFINER) is the only path, same reasoning as sale_items.

create table purchase_returns (
  id bigint generated always as identity primary key,
  store_id bigint not null references stores (id) on delete cascade,
  purchase_id bigint not null references purchases (id) on delete restrict,
  return_number text not null,
  return_date timestamptz not null default now(),
  total_credit numeric(12, 2) not null default 0,
  reason text,
  user_id uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create unique index purchase_returns_store_return_number_key on purchase_returns (store_id, return_number);
create index purchase_returns_store_id_idx on purchase_returns (store_id);
create index purchase_returns_purchase_id_idx on purchase_returns (purchase_id);

create table purchase_return_items (
  id bigint generated always as identity primary key,
  purchase_return_id bigint not null references purchase_returns (id) on delete cascade,
  purchase_item_id bigint not null references purchase_items (id) on delete restrict,
  medicine_id bigint not null references medicines (id) on delete restrict,
  batch_id bigint not null references medicine_batches (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  credit_amount numeric(12, 2) not null
);

create index purchase_return_items_purchase_return_id_idx on purchase_return_items (purchase_return_id);
create index purchase_return_items_purchase_item_id_idx on purchase_return_items (purchase_item_id);

alter table purchase_returns enable row level security;
alter table purchase_return_items enable row level security;

create policy purchase_returns_platform_admin_all on purchase_returns
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy purchase_returns_select_same_store on purchase_returns
  for select to authenticated
  using (store_id = (select private.current_store_id()));

create policy purchase_return_items_platform_admin_all on purchase_return_items
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

create policy purchase_return_items_select_same_store on purchase_return_items
  for select to authenticated
  using (
    exists (
      select 1 from purchase_returns pr
      where pr.id = purchase_return_items.purchase_return_id
        and pr.store_id = (select private.current_store_id())
    )
  );

-- p_items shape: [{"sale_item_id": 1, "quantity": 2}, ...]
create or replace function public.create_sale_return(
  p_store_id bigint,
  p_sale_id bigint,
  p_items jsonb,
  p_reason text default null
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_sale_customer_id bigint;
  v_return_id bigint;
  v_return_number text;
  v_item jsonb;
  v_sale_item_id bigint;
  v_quantity integer;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_orig_quantity integer;
  v_orig_free_quantity integer;
  v_unit_price numeric(10,2);
  v_discount_percent numeric(5,2);
  v_already_returned integer;
  v_line_refund numeric(12,2);
  v_total_refund numeric(12,2) := 0;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to process returns for this store';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'a return must have at least one item';
  end if;

  select customer_id into v_sale_customer_id
  from public.sales
  where id = p_sale_id and store_id = p_store_id;

  if not found then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  select 'RET-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_return_number
  from public.sale_returns
  where store_id = p_store_id and return_date::date = current_date;

  insert into public.sale_returns (
    store_id, sale_id, return_number, reason, user_id
  ) values (
    p_store_id, p_sale_id, v_return_number, p_reason, (select auth.uid())
  ) returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_sale_item_id := (v_item ->> 'sale_item_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);

    if v_quantity <= 0 then
      raise exception 'return quantity must be positive for sale item %', v_sale_item_id;
    end if;

    select medicine_id, batch_id, quantity, free_quantity, unit_price, discount_percent
    into v_medicine_id, v_batch_id, v_orig_quantity, v_orig_free_quantity, v_unit_price, v_discount_percent
    from public.sale_items
    where id = v_sale_item_id and sale_id = p_sale_id;

    if not found then
      raise exception 'sale item % not found on this sale', v_sale_item_id;
    end if;

    select coalesce(sum(quantity), 0) into v_already_returned
    from public.sale_return_items
    where sale_item_id = v_sale_item_id;

    if v_already_returned + v_quantity > v_orig_quantity + v_orig_free_quantity then
      raise exception 'cannot return % units of sale item % — only % remain returnable',
        v_quantity, v_sale_item_id, (v_orig_quantity + v_orig_free_quantity - v_already_returned);
    end if;

    v_line_refund := round(
      (v_quantity::numeric / (v_orig_quantity + v_orig_free_quantity))
      * (v_orig_quantity * v_unit_price * (1 - v_discount_percent / 100)),
      2
    );

    insert into public.sale_return_items (
      sale_return_id, sale_item_id, medicine_id, batch_id, quantity, refund_amount
    ) values (
      v_return_id, v_sale_item_id, v_medicine_id, v_batch_id, v_quantity, v_line_refund
    );

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand + v_quantity
    where id = v_batch_id;

    v_total_refund := v_total_refund + v_line_refund;
  end loop;

  update public.sale_returns
  set total_refund = round(v_total_refund, 2)
  where id = v_return_id;

  if v_sale_customer_id is not null and v_total_refund > 0 then
    insert into public.customer_credit_transactions (
      store_id, customer_id, sale_id, type, amount, note, created_by
    ) values (
      p_store_id, v_sale_customer_id, p_sale_id, 'adjustment', -round(v_total_refund, 2),
      'Sale return ' || v_return_number, (select auth.uid())
    );
  end if;

  return v_return_id;
end;
$$;

-- p_items shape: [{"purchase_item_id": 1, "quantity": 2}, ...]
create or replace function public.create_purchase_return(
  p_store_id bigint,
  p_purchase_id bigint,
  p_items jsonb,
  p_reason text default null
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_store_id bigint;
  v_purchase_supplier_id bigint;
  v_return_id bigint;
  v_return_number text;
  v_item jsonb;
  v_purchase_item_id bigint;
  v_quantity integer;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_orig_quantity integer;
  v_orig_free_quantity integer;
  v_unit_cost numeric(10,2);
  v_discount_percent numeric(5,2);
  v_already_returned integer;
  v_batch_qty integer;
  v_line_credit numeric(12,2);
  v_total_credit numeric(12,2) := 0;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to process returns for this store';
  end if;

  if not (select private.can_edit_inventory()) then
    raise exception 'not authorized to process purchase returns';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'a return must have at least one item';
  end if;

  select supplier_id into v_purchase_supplier_id
  from public.purchases
  where id = p_purchase_id and store_id = p_store_id;

  if not found then
    raise exception 'purchase % not found for this store', p_purchase_id;
  end if;

  select 'PRET-' || to_char(now(), 'YYYYMMDD') || '-'
    || lpad((count(*) + 1)::text, 4, '0')
  into v_return_number
  from public.purchase_returns
  where store_id = p_store_id and return_date::date = current_date;

  insert into public.purchase_returns (
    store_id, purchase_id, return_number, reason, user_id
  ) values (
    p_store_id, p_purchase_id, v_return_number, p_reason, (select auth.uid())
  ) returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_purchase_item_id := (v_item ->> 'purchase_item_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);

    if v_quantity <= 0 then
      raise exception 'return quantity must be positive for purchase item %', v_purchase_item_id;
    end if;

    select medicine_id, batch_id, quantity, free_quantity, unit_cost, discount_percent
    into v_medicine_id, v_batch_id, v_orig_quantity, v_orig_free_quantity, v_unit_cost, v_discount_percent
    from public.purchase_items
    where id = v_purchase_item_id and purchase_id = p_purchase_id;

    if not found then
      raise exception 'purchase item % not found on this purchase', v_purchase_item_id;
    end if;

    select coalesce(sum(quantity), 0) into v_already_returned
    from public.purchase_return_items
    where purchase_item_id = v_purchase_item_id;

    if v_already_returned + v_quantity > v_orig_quantity + v_orig_free_quantity then
      raise exception 'cannot return % units of purchase item % — only % remain returnable',
        v_quantity, v_purchase_item_id, (v_orig_quantity + v_orig_free_quantity - v_already_returned);
    end if;

    -- Returning to the supplier removes stock — lock and verify enough is
    -- still on hand (some of this batch may already have been sold).
    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id
    for update;

    if v_batch_qty < v_quantity then
      raise exception 'insufficient stock in batch % to return: have %, need %',
        v_batch_id, v_batch_qty, v_quantity;
    end if;

    v_line_credit := round(
      (v_quantity::numeric / (v_orig_quantity + v_orig_free_quantity))
      * (v_orig_quantity * v_unit_cost * (1 - v_discount_percent / 100)),
      2
    );

    insert into public.purchase_return_items (
      purchase_return_id, purchase_item_id, medicine_id, batch_id, quantity, credit_amount
    ) values (
      v_return_id, v_purchase_item_id, v_medicine_id, v_batch_id, v_quantity, v_line_credit
    );

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - v_quantity
    where id = v_batch_id;

    v_total_credit := v_total_credit + v_line_credit;
  end loop;

  update public.purchase_returns
  set total_credit = round(v_total_credit, 2)
  where id = v_return_id;

  if v_total_credit > 0 then
    insert into public.supplier_payable_transactions (
      store_id, supplier_id, purchase_id, type, amount, note, created_by
    ) values (
      p_store_id, v_purchase_supplier_id, p_purchase_id, 'adjustment', -round(v_total_credit, 2),
      'Purchase return ' || v_return_number, (select auth.uid())
    );
  end if;

  return v_return_id;
end;
$$;
