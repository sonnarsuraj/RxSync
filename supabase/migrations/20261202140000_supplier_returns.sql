-- Return to Supplier (2026-12-02, store owner request): send expired, slow-moving or damaged stock back to a supplier
-- and get ONE credit note for the whole lot, with no original purchase needed.
--
-- The existing purchase return (create_purchase_return) is tied to one recorded purchase: stock that came in as opening
-- stock or by Excel import could not be returned at all, an expired batch was matched to the medicine's LATEST
-- purchase (capping the quantity wrongly when it came from an older one), and each medicine was a separate note.
--
-- This is a separate record (purchase_returns.purchase_id is required and every report joins it to purchases):
--   supplier_returns / supplier_return_items, numbered SRET-YYYYMMDD-NNNN by the locked generator, written only by
--   public.create_supplier_return(). Credit per unit defaults to the batch's net cost + GST (the same basis as
--   create_purchase_return) and can be set per line (distributors sometimes credit at another rate). Stock goes down
--   per batch (locked, never below zero); the supplier's balance goes down through a ledger 'adjustment' row (the only
--   way it may change). Tenant-table rules: store_id default, RLS (read own store, platform admin all, no client
--   writes), billing-gate trigger, RPC revoked from public/anon.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table public.supplier_returns (
  id bigint generated always as identity primary key,
  store_id bigint not null default private.current_store_id() references public.stores (id),
  supplier_id bigint not null references public.suppliers (id),
  return_number text not null,
  return_date timestamptz not null default now(),
  reason text check (reason is null or char_length(reason) <= 300),
  total_credit numeric(12, 2) not null default 0 check (total_credit >= 0 and total_credit < 1e12),
  user_id uuid not null,
  created_at timestamptz not null default now(),
  constraint supplier_returns_store_number_key unique (store_id, return_number)
);
create index supplier_returns_store_date_idx on public.supplier_returns (store_id, return_date desc);
create index supplier_returns_supplier_idx on public.supplier_returns (supplier_id);

create table public.supplier_return_items (
  id bigint generated always as identity primary key,
  supplier_return_id bigint not null references public.supplier_returns (id) on delete cascade,
  medicine_id bigint not null references public.medicines (id),
  batch_id bigint not null references public.medicine_batches (id),
  quantity integer not null check (quantity > 0 and quantity <= 100000),
  unit_credit numeric(12, 2) not null check (unit_credit >= 0 and unit_credit < 1e9),
  credit_amount numeric(12, 2) not null check (credit_amount >= 0 and credit_amount < 1e12),
  reason text not null default 'other' check (reason in ('expired', 'near_expiry', 'non_moving', 'damaged', 'other'))
);
create index supplier_return_items_return_idx on public.supplier_return_items (supplier_return_id);
create index supplier_return_items_batch_idx on public.supplier_return_items (batch_id);

comment on table public.supplier_returns is 'Return to Supplier credit notes (SRET-…): stock sent back without needing the original purchase. Written only by create_supplier_return().';
comment on table public.supplier_return_items is 'Lines of a supplier return: batch, quantity, credit per unit and why it went back.';

-- ---------------------------------------------------------------------------
-- 2. Access: read own store, platform admin all, no client writes (the RPC writes as its owner)
-- ---------------------------------------------------------------------------
alter table public.supplier_returns enable row level security;
alter table public.supplier_return_items enable row level security;

create policy supplier_returns_select_same_store on public.supplier_returns
  for select to authenticated using (store_id = (select private.current_store_id()));
create policy supplier_returns_platform_admin_all on public.supplier_returns
  for all to authenticated using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));
create policy supplier_return_items_select_same_store on public.supplier_return_items
  for select to authenticated using (exists (
    select 1 from public.supplier_returns r
    where r.id = supplier_return_items.supplier_return_id and r.store_id = (select private.current_store_id())
  ));
create policy supplier_return_items_platform_admin_all on public.supplier_return_items
  for all to authenticated using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));

-- Read-only for signed-in users (nothing for anon): every write goes through create_supplier_return().
revoke all on table public.supplier_returns, public.supplier_return_items from public, anon, authenticated;
grant select on table public.supplier_returns, public.supplier_return_items to authenticated;

create trigger supplier_returns_enforce_good_standing
  before insert or update or delete on public.supplier_returns
  for each row execute function private.enforce_store_good_standing();

-- ---------------------------------------------------------------------------
-- 3. Numbering: SRET-YYYYMMDD-NNNN (same locked generator as INV- / RET- / PRET-)
-- ---------------------------------------------------------------------------
create or replace function private.next_daily_doc_number(p_kind text, p_store_id bigint)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_today date := private.store_today();
  v_start timestamptz := v_today::timestamp at time zone 'Asia/Kolkata';
  v_end timestamptz := (v_today + 1)::timestamp at time zone 'Asia/Kolkata';
  v_prefix text;
  v_n integer;
  v_number text;
  v_taken boolean;
begin
  if p_kind not in ('sale', 'sale_return', 'purchase_return', 'supplier_return') then
    raise exception 'unknown document kind %', p_kind;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('doc_number:' || p_kind || ':' || p_store_id::text, 0));

  if p_kind = 'sale' then
    v_prefix := 'INV-';
    select count(*) into v_n from public.sales
    where store_id = p_store_id and sale_date >= v_start and sale_date < v_end;
  elsif p_kind = 'sale_return' then
    v_prefix := 'RET-';
    select count(*) into v_n from public.sale_returns
    where store_id = p_store_id and return_date >= v_start and return_date < v_end;
  elsif p_kind = 'purchase_return' then
    v_prefix := 'PRET-';
    select count(*) into v_n from public.purchase_returns
    where store_id = p_store_id and return_date >= v_start and return_date < v_end;
  else
    v_prefix := 'SRET-';
    select count(*) into v_n from public.supplier_returns
    where store_id = p_store_id and return_date >= v_start and return_date < v_end;
  end if;

  v_prefix := v_prefix || to_char(v_today, 'YYYYMMDD') || '-';

  loop
    v_n := v_n + 1;
    v_number := v_prefix || case when v_n < 10000 then lpad(v_n::text, 4, '0') else v_n::text end;
    if p_kind = 'sale' then
      select exists (select 1 from public.sales where store_id = p_store_id and sale_number = v_number) into v_taken;
    elsif p_kind = 'sale_return' then
      select exists (select 1 from public.sale_returns where store_id = p_store_id and return_number = v_number) into v_taken;
    elsif p_kind = 'purchase_return' then
      select exists (select 1 from public.purchase_returns where store_id = p_store_id and return_number = v_number) into v_taken;
    else
      select exists (select 1 from public.supplier_returns where store_id = p_store_id and return_number = v_number) into v_taken;
    end if;
    exit when not v_taken;
  end loop;

  return v_number;
end;
$$;
revoke all on function private.next_daily_doc_number(text, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. The return itself
--    p_items: [{"batch_id": 1, "quantity": 5, "unit_credit": 42.10 (optional), "reason": "expired" (optional)}, ...]
-- ---------------------------------------------------------------------------
create or replace function public.create_supplier_return(
  p_store_id bigint,
  p_supplier_id bigint,
  p_items jsonb,
  p_reason text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_caller_store_id bigint;
  v_return_id bigint;
  v_return_number text;
  v_item jsonb;
  v_batch_id bigint;
  v_quantity integer;
  v_reason text;
  v_credit_text text;
  v_unit_credit numeric;
  v_medicine_id bigint;
  v_batch_qty integer;
  v_cost numeric;
  v_gst numeric;
  v_line_credit numeric(12, 2);
  v_total_credit numeric(12, 2) := 0;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = v_uid and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to process returns for this store';
  end if;

  if not (select private.can_edit_inventory()) then
    raise exception 'not authorized to process supplier returns';
  end if;

  if not exists (select 1 from public.suppliers where id = p_supplier_id and store_id = p_store_id) then
    raise exception 'supplier % not found for this store', p_supplier_id;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'a return must have at least one item';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'too many lines in one return (max 500)';
  end if;

  v_return_number := private.next_daily_doc_number('supplier_return', p_store_id);

  insert into public.supplier_returns (store_id, supplier_id, return_number, reason, user_id)
  values (p_store_id, p_supplier_id, v_return_number, nullif(btrim(p_reason), ''), v_uid)
  returning id into v_return_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_batch_id := (v_item ->> 'batch_id')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_reason := coalesce(nullif(v_item ->> 'reason', ''), 'other');

    if v_quantity <= 0 then
      raise exception 'return quantity must be positive for batch %', v_batch_id;
    end if;
    if v_reason not in ('expired', 'near_expiry', 'non_moving', 'damaged', 'other') then
      raise exception 'unknown return reason %', v_reason;
    end if;

    -- Lock the batch: a sale or another return at the same moment can't take the same units.
    select b.medicine_id, b.quantity_on_hand, b.purchase_price, m.gst_percent
    into v_medicine_id, v_batch_qty, v_cost, v_gst
    from public.medicine_batches b
    join public.medicines m on m.id = b.medicine_id
    where b.id = v_batch_id and b.store_id = p_store_id
    for update of b;

    if v_medicine_id is null then
      raise exception 'batch % not found for this store', v_batch_id;
    end if;
    if v_batch_qty < v_quantity then
      raise exception 'insufficient stock in batch % to return: have %, need %', v_batch_id, v_batch_qty, v_quantity;
    end if;

    -- Credit per unit: as given, else the batch's net cost (GST-exclusive, net of discount) plus GST.
    v_credit_text := nullif(btrim(v_item ->> 'unit_credit'), '');
    if v_credit_text is not null then
      v_unit_credit := v_credit_text::numeric;
      if not (v_unit_credit >= 0 and v_unit_credit < 1e9) then
        raise exception 'credit per unit must be zero or more for batch %', v_batch_id;
      end if;
    else
      v_unit_credit := coalesce(v_cost, 0) * (1 + coalesce(v_gst, 0) / 100);
    end if;
    v_unit_credit := round(v_unit_credit, 2);
    v_line_credit := round(v_quantity * v_unit_credit, 2);

    insert into public.supplier_return_items (supplier_return_id, medicine_id, batch_id, quantity, unit_credit, credit_amount, reason)
    values (v_return_id, v_medicine_id, v_batch_id, v_quantity, v_unit_credit, v_line_credit, v_reason);

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - v_quantity
    where id = v_batch_id;

    v_total_credit := v_total_credit + v_line_credit;
  end loop;

  update public.supplier_returns set total_credit = round(v_total_credit, 2) where id = v_return_id;

  -- The supplier's balance only changes through its ledger (AFTER INSERT trigger), never directly.
  if v_total_credit > 0 then
    insert into public.supplier_payable_transactions (store_id, supplier_id, purchase_id, type, amount, note, created_by)
    values (p_store_id, p_supplier_id, null, 'adjustment', -round(v_total_credit, 2), 'Supplier return ' || v_return_number, v_uid);
  end if;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    v_uid, p_store_id, 'supplier_return.created', v_return_id::text,
    jsonb_build_object('return_number', v_return_number, 'supplier_id', p_supplier_id, 'total_credit', round(v_total_credit, 2),
                       'lines', jsonb_array_length(p_items))
  );

  return v_return_id;
end;
$$;

revoke all on function public.create_supplier_return(bigint, bigint, jsonb, text) from public, anon;
grant execute on function public.create_supplier_return(bigint, bigint, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Functions that must know about the new line table (copied from the LIVE definitions, one change each)
-- ---------------------------------------------------------------------------
-- merge_medicines deletes the source medicine/batch after moving every line that points at it; without these two
-- lines a medicine that was ever returned to a supplier could not be merged (FK violation).
CREATE OR REPLACE FUNCTION public.merge_medicines(p_source_id bigint, p_target_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_source record;
  v_target record;
  v_batch record;
  v_target_batch_id bigint;
begin
  select store_id into v_caller_store_id
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_caller_store_id is null or not (select private.can_edit_inventory()) then
    raise exception 'only an owner or pharmacist can merge medicines';
  end if;

  if p_source_id = p_target_id then
    raise exception 'cannot merge a medicine into itself';
  end if;

  perform 1 from public.medicines
  where id in (p_source_id, p_target_id)
  order by id
  for update;

  select * into v_source from public.medicines where id = p_source_id and store_id = v_caller_store_id;
  select * into v_target from public.medicines where id = p_target_id and store_id = v_caller_store_id;

  if v_source.id is null or v_target.id is null then
    raise exception 'medicine not found for this store';
  end if;

  if v_source.pack_size is distinct from v_target.pack_size
     or v_source.unit_label is distinct from v_target.unit_label then
    raise exception 'pack size or unit differs between the two medicines';
  end if;

  for v_batch in
    select * from public.medicine_batches where medicine_id = p_source_id for update
  loop
    select id into v_target_batch_id
    from public.medicine_batches
    where medicine_id = p_target_id and batch_no = v_batch.batch_no
    for update;

    if v_target_batch_id is null then
      update public.medicine_batches set medicine_id = p_target_id, updated_at = now() where id = v_batch.id;
    else
      update public.sale_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.purchase_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.stock_adjustments set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.sale_return_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.purchase_return_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.supplier_return_items set batch_id = v_target_batch_id where batch_id = v_batch.id;
      update public.medicine_batches
      set quantity_on_hand = quantity_on_hand + v_batch.quantity_on_hand,
          mrp = case when mrp > 0 then mrp else v_batch.mrp end,
          updated_at = now()
      where id = v_target_batch_id;
      delete from public.medicine_batches where id = v_batch.id;
    end if;
  end loop;

  update public.sale_items set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.purchase_items set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.stock_adjustments set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.sale_return_items set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.purchase_return_items set medicine_id = p_target_id where medicine_id = p_source_id;
  update public.supplier_return_items set medicine_id = p_target_id where medicine_id = p_source_id;

  delete from public.medicines where id = p_source_id;

  -- Barcode is unique per store, so it can only move after the source row
  -- is gone.
  update public.medicines
  set barcode = coalesce(barcode, v_source.barcode),
      generic_name = coalesce(generic_name, v_source.generic_name),
      company = coalesce(company, v_source.company),
      hsn_code = coalesce(hsn_code, v_source.hsn_code),
      is_active = true
  where id = p_target_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), v_caller_store_id, 'medicine.merge', p_target_id::text,
    jsonb_build_object('source_id', p_source_id, 'source_name', v_source.name, 'target_name', v_target.name)
  );
end;
$function$;

-- admin_delete_store deletes a store's rows child-first; supplier_returns references suppliers and the store.
CREATE OR REPLACE FUNCTION public.admin_delete_store(p_store_id bigint, p_confirm_name text)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_store record;
  v_users uuid[];
begin
  perform private.require_platform_admin();

  select id, name, closed_at into v_store from public.stores where id = p_store_id for update;
  if v_store.id is null then
    raise exception 'store % not found', p_store_id;
  end if;

  if p_confirm_name is distinct from v_store.name then
    raise exception 'confirmation name does not match';
  end if;

  if not private.is_test_store(p_store_id)
     and (v_store.closed_at is null or v_store.closed_at > now() - interval '30 days') then
    raise exception 'store must be closed for 30 days before deletion';
  end if;

  select coalesce(array_agg(id), '{}') into v_users from public.profiles where store_id = p_store_id;

  delete from public.sale_returns where store_id = p_store_id;
  delete from public.purchase_returns where store_id = p_store_id;
  delete from public.supplier_returns where store_id = p_store_id;
  delete from public.sales where store_id = p_store_id;
  delete from public.purchases where store_id = p_store_id;
  delete from public.stock_adjustments where store_id = p_store_id;
  delete from public.customer_credit_transactions where store_id = p_store_id;
  delete from public.supplier_payable_transactions where store_id = p_store_id;
  delete from public.expenses where store_id = p_store_id;
  delete from public.feedback where store_id = p_store_id;
  delete from public.chat_conversations where store_id = p_store_id;
  delete from public.medicine_batches where store_id = p_store_id;
  delete from public.medicines where store_id = p_store_id;
  delete from public.customers where store_id = p_store_id;
  delete from public.suppliers where store_id = p_store_id;
  delete from public.profiles where store_id = p_store_id;
  delete from public.stores where id = p_store_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    (select auth.uid()), null, 'admin.store_deleted', p_store_id::text,
    jsonb_build_object('store_name', v_store.name, 'users_removed', coalesce(array_length(v_users, 1), 0))
  );

  return v_users;
end;
$function$;

notify pgrst, 'reload schema';
