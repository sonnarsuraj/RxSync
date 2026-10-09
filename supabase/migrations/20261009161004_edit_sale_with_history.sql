-- Edit a completed bill: change quantities / free units / line discount,
-- remove lines, add new lines, change the bill discount — with stock, GST,
-- totals and the customer's Udhaar balance all recomputed server-side in one
-- transaction, and a revision history kept for the store owner.
--
-- This reverses the 2026-10-01 "no line-item editing" call (brain.md) at
-- store owners' request, with these guard rails instead:
--   * owner / pharmacist only, mandatory reason, audit_logs row per edit
--   * completed bills only; never a bill with a return (returns point at
--     sale_items rows) and never a pre-16-Jul-2026 bill (old GST formula)
--   * edit window: until the 10th of the month after the bill (IST) — the
--     GSTR-1 filing cutoff; after that Return Items is the only correction
--   * optimistic lock: the caller passes the sales.updated_at it loaded, so
--     two devices editing the same bill can't silently overwrite each other
--   * lines already on the bill keep their ORIGINAL price/GST/MRP; only newly
--     added lines are priced at today's selling price (same checks as
--     create_sale: active medicine, unexpired batch, price <= MRP)
--   * units go back to / come from the exact batch on the line, never FEFO
--     re-picking; extra units from an expired batch are refused
--   * payment: a walk-in bill can never be left with amount_paid > total
--     (the difference must be refunded); a customer bill may keep the
--     already-collected excess as advance, but amount_paid can't grow past
--     what was actually collected unless the new total covers it
--   * a no-op edit is rejected so history only records real changes
--
-- Money columns on public.sales can now only change through SECURITY DEFINER
-- functions: a guard trigger refuses direct PostgREST updates to them (the
-- sales_update RLS policy otherwise lets owner/pharmacist/accountant rewrite
-- a bill's total directly).

alter table public.sales
  add column if not exists edit_count integer not null default 0,
  add column if not exists last_edited_at timestamptz,
  add column if not exists last_edited_by uuid references auth.users(id) on delete set null;

create table if not exists public.sale_revisions (
  id bigint generated always as identity primary key,
  store_id bigint not null default private.current_store_id() references public.stores(id) on delete cascade,
  sale_id bigint not null references public.sales(id) on delete cascade,
  revision_no integer not null,
  edited_by uuid references auth.users(id) on delete set null,
  edited_at timestamptz not null default now(),
  reason text not null,
  before_total numeric(12,2) not null,
  after_total numeric(12,2) not null,
  before_amount_paid numeric(12,2) not null,
  after_amount_paid numeric(12,2) not null,
  -- One entry per line that changed: name, batch, old/new qty, free, disc%.
  -- old_* null = line added, new_* null = line removed.
  changes jsonb not null default '[]'::jsonb,
  -- Full bill (header + every line) exactly as it was before this edit.
  before_snapshot jsonb not null,
  unique (sale_id, revision_no)
);

create index if not exists sale_revisions_store_id_idx on public.sale_revisions (store_id);

alter table public.sale_revisions enable row level security;

drop policy if exists sale_revisions_select_same_store on public.sale_revisions;
create policy sale_revisions_select_same_store on public.sale_revisions
  for select to authenticated
  using (store_id = (select private.current_store_id()));

drop policy if exists sale_revisions_platform_admin_all on public.sale_revisions;
create policy sale_revisions_platform_admin_all on public.sale_revisions
  for all to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

drop trigger if exists sale_revisions_enforce_good_standing on public.sale_revisions;
create trigger sale_revisions_enforce_good_standing
  before insert or update or delete on public.sale_revisions
  for each row execute function private.enforce_store_good_standing();

-- Last IST date a bill dated p_sale_date can still be edited (10th of the
-- following month). Mirrored in src/lib/sale-edit.ts for the UI.
create or replace function private.sale_edit_deadline(p_sale_date timestamptz)
returns date
language sql
stable
set search_path to ''
as $$
  select (date_trunc('month', (p_sale_date at time zone 'Asia/Kolkata')) + interval '1 month' + interval '9 days')::date;
$$;

create or replace function private.guard_sales_money_columns()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- SECURITY DEFINER RPCs run as their owner, service_role is server-only;
  -- only a direct client UPDATE runs as authenticated/anon.
  if current_user in ('authenticated', 'anon') and (
    new.subtotal is distinct from old.subtotal
    or new.discount_amount is distinct from old.discount_amount
    or new.cgst_amount is distinct from old.cgst_amount
    or new.sgst_amount is distinct from old.sgst_amount
    or new.igst_amount is distinct from old.igst_amount
    or new.total is distinct from old.total
    or new.amount_paid is distinct from old.amount_paid
    or new.status is distinct from old.status
    or new.customer_id is distinct from old.customer_id
    or new.sale_number is distinct from old.sale_number
    or new.sale_date is distinct from old.sale_date
    or new.edit_count is distinct from old.edit_count
    or new.last_edited_at is distinct from old.last_edited_at
    or new.last_edited_by is distinct from old.last_edited_by
  ) then
    raise exception 'bill amounts can only be changed through Edit Bill / Edit Payment / Cancel'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists sales_guard_money_columns on public.sales;
create trigger sales_guard_money_columns
  before update on public.sales
  for each row execute function private.guard_sales_money_columns();

create or replace function public.edit_sale(
  p_store_id bigint,
  p_sale_id bigint,
  p_expected_updated_at timestamptz,
  p_items jsonb,
  p_discount_amount numeric,
  p_amount_paid numeric,
  p_reason text,
  p_prescription_note text default null
)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_caller_store_id bigint;
  v_caller_role public.user_role;
  v_sale public.sales%rowtype;
  v_item jsonb;
  v_line record;
  v_sale_item_id bigint;
  v_medicine_id bigint;
  v_batch_id bigint;
  v_quantity integer;
  v_free_quantity integer;
  v_discount_percent numeric(5,2);
  v_unit_price numeric(10,2);
  v_gst_percent numeric(5,2);
  v_mrp numeric(10,2);
  v_rx boolean;
  v_any_rx boolean := false;
  v_batch_qty integer;
  v_batch_expiry date;
  v_batch_mrp numeric(10,2);
  v_old_units integer;
  v_kept_ids bigint[] := '{}';
  v_line_total_inclusive numeric(12,2);
  v_line_taxable_value numeric(12,2);
  v_line_gst numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_total numeric(12,2) := 0;
  v_discount_ratio numeric;
  v_credit_amount numeric(12,2);
  v_old_credit_sum numeric(12,2);
  v_delta numeric(12,2);
  v_customer_balance numeric(12,2);
  v_customer_credit_limit numeric(12,2);
  v_before jsonb;
  v_after_items jsonb;
  v_changes jsonb;
  v_revision integer;
  v_prescription_note text;
begin
  select store_id, role into v_caller_store_id, v_caller_role
  from public.profiles
  where id = v_uid and is_active;

  if v_caller_store_id is null or v_caller_store_id <> p_store_id then
    raise exception 'not authorized to edit a sale for this store';
  end if;

  if v_caller_role is null or v_caller_role not in ('owner', 'pharmacist', 'platform_admin') then
    raise exception 'only an owner or pharmacist can edit a bill';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'a reason is required to edit a bill';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'sale must have at least one item';
  end if;

  if p_discount_amount is null or p_discount_amount < 0 then
    raise exception 'discount cannot be negative';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  if v_sale.status <> 'completed' then
    raise exception 'only a completed sale can be edited';
  end if;

  if p_expected_updated_at is null or v_sale.updated_at <> p_expected_updated_at then
    raise exception 'bill was changed by someone else — reload and try again';
  end if;

  if v_sale.sale_date < '2026-07-16'::date then
    raise exception 'bills dated before 16-Jul-2026 cannot be edited';
  end if;

  if (now() at time zone 'Asia/Kolkata')::date > private.sale_edit_deadline(v_sale.sale_date) then
    raise exception 'edit window for this bill closed on %', private.sale_edit_deadline(v_sale.sale_date);
  end if;

  -- Lock the lines before checking for returns: create_sale_return locks the
  -- sale_items row it returns against, so a concurrent return either already
  -- committed (seen below) or waits for this edit to finish.
  perform 1 from public.sale_items where sale_id = p_sale_id for update;

  if exists (select 1 from public.sale_returns where sale_id = p_sale_id) then
    raise exception 'sale has returns — use Return Items instead of editing';
  end if;

  select jsonb_build_object(
    'subtotal', v_sale.subtotal,
    'discount_amount', v_sale.discount_amount,
    'cgst_amount', v_sale.cgst_amount,
    'sgst_amount', v_sale.sgst_amount,
    'igst_amount', v_sale.igst_amount,
    'total', v_sale.total,
    'amount_paid', v_sale.amount_paid,
    'payment_mode', v_sale.payment_mode,
    'customer_id', v_sale.customer_id,
    'prescription_note', v_sale.prescription_note,
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'sale_item_id', si.id,
      'medicine_id', si.medicine_id,
      'medicine_name', m.name,
      'batch_id', si.batch_id,
      'batch_no', b.batch_no,
      'quantity', si.quantity,
      'free_quantity', si.free_quantity,
      'unit_price', si.unit_price,
      'discount_percent', si.discount_percent,
      'gst_percent', si.gst_percent,
      'mrp', si.mrp
    ) order by si.id), '[]'::jsonb)
  )
  into v_before
  from public.sale_items si
  join public.medicines m on m.id = si.medicine_id
  join public.medicine_batches b on b.id = si.batch_id
  where si.sale_id = p_sale_id;

  -- Lock every batch this edit can touch, in id order, before changing any.
  perform 1
  from public.medicine_batches
  where store_id = p_store_id
    and id in (
      select batch_id from public.sale_items where sale_id = p_sale_id
      union
      select (e ->> 'batch_id')::bigint from jsonb_array_elements(p_items) e
      where nullif(e ->> 'batch_id', '') is not null
    )
  order by id
  for update;

  -- 1) Put every original unit (paid + free) back on its own batch. Step 2
  --    then takes the edited quantities out again, so an unchanged line nets
  --    to zero and a reduced line leaves the difference in stock.
  for v_line in
    select batch_id, sum(quantity + free_quantity) as qty
    from public.sale_items
    where sale_id = p_sale_id
    group by batch_id
  loop
    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand + v_line.qty
    where id = v_line.batch_id;
  end loop;

  -- 2) Apply the edited bill.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_sale_item_id := nullif(v_item ->> 'sale_item_id', '')::bigint;
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    v_free_quantity := coalesce((v_item ->> 'free_quantity')::integer, 0);
    v_discount_percent := coalesce((v_item ->> 'discount_percent')::numeric, 0);
    v_medicine_id := null;
    v_batch_id := null;
    v_unit_price := null;
    v_gst_percent := null;
    v_mrp := null;
    v_rx := false;

    if v_quantity <= 0 then
      raise exception 'quantity must be positive for every line — remove the line instead';
    end if;

    if v_free_quantity < 0 then
      raise exception 'free quantity cannot be negative';
    end if;

    if v_discount_percent < 0 or v_discount_percent > 100 then
      raise exception 'discount percent must be between 0 and 100';
    end if;

    if v_sale_item_id is not null then
      -- A line that was already on the bill: original price/GST/MRP/batch.
      if v_sale_item_id = any(v_kept_ids) then
        raise exception 'sale item % listed twice', v_sale_item_id;
      end if;

      select medicine_id, batch_id, unit_price, gst_percent, mrp, quantity + free_quantity
      into v_medicine_id, v_batch_id, v_unit_price, v_gst_percent, v_mrp, v_old_units
      from public.sale_items
      where id = v_sale_item_id and sale_id = p_sale_id;

      if not found then
        raise exception 'sale item % not found on this sale', v_sale_item_id;
      end if;

      select quantity_on_hand, expiry_date into v_batch_qty, v_batch_expiry
      from public.medicine_batches
      where id = v_batch_id;

      if v_quantity + v_free_quantity > v_old_units and v_batch_expiry < current_date then
        raise exception 'batch % has expired (expiry %) and cannot be sold', v_batch_id, v_batch_expiry;
      end if;

      select prescription_required into v_rx from public.medicines where id = v_medicine_id;

      update public.sale_items
      set quantity = v_quantity,
          free_quantity = v_free_quantity,
          discount_percent = v_discount_percent
      where id = v_sale_item_id;
    else
      -- A new line: priced and validated exactly like create_sale.
      v_medicine_id := (v_item ->> 'medicine_id')::bigint;
      v_batch_id := (v_item ->> 'batch_id')::bigint;

      select selling_price, gst_percent, prescription_required
      into v_unit_price, v_gst_percent, v_rx
      from public.medicines
      where id = v_medicine_id and store_id = p_store_id and is_active;

      if v_unit_price is null then
        raise exception 'medicine % not found for this store', v_medicine_id;
      end if;

      select quantity_on_hand, expiry_date, mrp into v_batch_qty, v_batch_expiry, v_batch_mrp
      from public.medicine_batches
      where id = v_batch_id and medicine_id = v_medicine_id and store_id = p_store_id;

      if v_batch_qty is null then
        raise exception 'batch % not found for medicine %', v_batch_id, v_medicine_id;
      end if;

      if v_batch_expiry < current_date then
        raise exception 'batch % has expired (expiry %) and cannot be sold', v_batch_id, v_batch_expiry;
      end if;

      if v_batch_mrp > 0 and v_unit_price > v_batch_mrp then
        raise exception 'unit price (%) exceeds MRP (%) for medicine % batch %',
          v_unit_price, v_batch_mrp, v_medicine_id, v_batch_id;
      end if;

      v_mrp := case when v_batch_mrp > 0 then v_batch_mrp else v_unit_price end;

      insert into public.sale_items (
        sale_id, medicine_id, batch_id, quantity, free_quantity, unit_price, mrp, discount_percent, gst_percent
      ) values (
        p_sale_id, v_medicine_id, v_batch_id, v_quantity, v_free_quantity, v_unit_price, v_mrp, v_discount_percent, v_gst_percent
      )
      returning id into v_sale_item_id;
    end if;

    v_kept_ids := v_kept_ids || v_sale_item_id;

    if coalesce(v_rx, false) then
      v_any_rx := true;
    end if;

    -- Re-read after step 1 and any earlier line on the same batch.
    select quantity_on_hand into v_batch_qty
    from public.medicine_batches
    where id = v_batch_id;

    if v_batch_qty < v_quantity + v_free_quantity then
      raise exception 'insufficient stock in batch %: have %, need %',
        v_batch_id, v_batch_qty, v_quantity + v_free_quantity;
    end if;

    update public.medicine_batches
    set quantity_on_hand = quantity_on_hand - (v_quantity + v_free_quantity)
    where id = v_batch_id;

    -- Same reverse-GST math as create_sale (unit_price is GST-inclusive).
    v_line_total_inclusive := v_quantity * v_unit_price * (1 - (v_discount_percent / 100));
    v_line_taxable_value := v_line_total_inclusive / (1 + (v_gst_percent / 100));
    v_line_gst := v_line_total_inclusive - v_line_taxable_value;

    v_subtotal := v_subtotal + v_line_taxable_value;
    v_cgst := v_cgst + (v_line_gst / 2);
    v_sgst := v_sgst + (v_line_gst / 2);
    v_total := v_total + v_line_total_inclusive;
  end loop;

  -- 3) Lines left out of the payload were removed (their stock went back in step 1).
  delete from public.sale_items
  where sale_id = p_sale_id and not (id = any(v_kept_ids));

  v_prescription_note := coalesce(nullif(trim(p_prescription_note), ''), v_sale.prescription_note);
  if v_any_rx and (v_prescription_note is null or trim(v_prescription_note) = '') then
    raise exception 'a prescription note is required — this sale includes one or more prescription-only medicines';
  end if;

  if p_discount_amount > v_total then
    raise exception 'discount cannot exceed the sale subtotal and tax';
  end if;

  if p_discount_amount > 0 and v_total > 0 then
    v_discount_ratio := p_discount_amount / v_total;
    v_cgst := v_cgst * (1 - v_discount_ratio);
    v_sgst := v_sgst * (1 - v_discount_ratio);
  end if;

  v_total := v_total - p_discount_amount;
  v_cgst := round(v_cgst, 2);
  v_sgst := round(v_sgst, 2);
  v_subtotal := v_total - v_cgst - v_sgst;
  v_total := round(v_total, 2);

  select coalesce(jsonb_agg(jsonb_build_object(
    'sale_item_id', si.id,
    'medicine_id', si.medicine_id,
    'medicine_name', m.name,
    'batch_id', si.batch_id,
    'batch_no', b.batch_no,
    'quantity', si.quantity,
    'free_quantity', si.free_quantity,
    'unit_price', si.unit_price,
    'discount_percent', si.discount_percent,
    'gst_percent', si.gst_percent,
    'mrp', si.mrp
  ) order by si.id), '[]'::jsonb)
  into v_after_items
  from public.sale_items si
  join public.medicines m on m.id = si.medicine_id
  join public.medicine_batches b on b.id = si.batch_id
  where si.sale_id = p_sale_id;

  if v_after_items = v_before -> 'items'
     and p_discount_amount = v_sale.discount_amount
     and p_amount_paid = v_sale.amount_paid
     and v_prescription_note is not distinct from v_sale.prescription_note
  then
    raise exception 'nothing changed on this bill';
  end if;

  -- Payment rules (see header).
  v_credit_amount := v_total - p_amount_paid;

  if v_credit_amount > 0 and v_sale.customer_id is null then
    raise exception 'a customer must be selected to sell on credit';
  end if;

  if v_credit_amount < 0 then
    if v_sale.customer_id is null then
      raise exception 'amount paid cannot exceed the new bill total for a walk-in customer — refund the difference';
    end if;
    if p_amount_paid > v_sale.amount_paid then
      raise exception 'amount paid cannot be more than was already collected on this bill';
    end if;
  end if;

  update public.sales
  set subtotal = round(v_subtotal, 2),
      discount_amount = p_discount_amount,
      cgst_amount = v_cgst,
      sgst_amount = v_sgst,
      -- Reset so the place-of-supply trigger re-derives IGST from the new
      -- CGST+SGST rather than adding the stale IGST on top.
      igst_amount = 0,
      total = v_total,
      amount_paid = p_amount_paid,
      prescription_note = v_prescription_note,
      edit_count = edit_count + 1,
      last_edited_at = now(),
      last_edited_by = v_uid
  where id = p_sale_id;

  -- Customer ledger: same convention as create_sale / update_sale_payment —
  -- this sale's own postings are its note-is-null rows (returns and
  -- cancellations carry a note), so post only the delta, note null, and the
  -- customer page folds it into the bill row.
  if v_sale.customer_id is not null then
    select coalesce(sum(amount), 0) into v_old_credit_sum
    from public.customer_credit_transactions
    where sale_id = p_sale_id and note is null;

    v_delta := v_credit_amount - v_old_credit_sum;

    if v_delta <> 0 then
      if v_delta > 0 then
        -- Only a bill that now owes MORE is checked against the limit; a
        -- reduction must never be blocked by an already-over-limit balance.
        select credit_balance, credit_limit into v_customer_balance, v_customer_credit_limit
        from public.customers
        where id = v_sale.customer_id and store_id = p_store_id
        for update;

        if v_customer_credit_limit is not null and (v_customer_balance + v_delta) > v_customer_credit_limit then
          raise exception 'sale declined: would put customer balance at % against a credit limit of %',
            v_customer_balance + v_delta, v_customer_credit_limit;
        end if;
      end if;

      insert into public.customer_credit_transactions (
        store_id, customer_id, sale_id, type, amount, created_by
      ) values (
        p_store_id, v_sale.customer_id, p_sale_id, 'adjustment', v_delta, v_uid
      );
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'medicine_name', coalesce(a.e ->> 'medicine_name', b.e ->> 'medicine_name'),
    'batch_no', coalesce(a.e ->> 'batch_no', b.e ->> 'batch_no'),
    'old_qty', (b.e ->> 'quantity')::int,
    'new_qty', (a.e ->> 'quantity')::int,
    'old_free', (b.e ->> 'free_quantity')::int,
    'new_free', (a.e ->> 'free_quantity')::int,
    'old_disc', (b.e ->> 'discount_percent')::numeric,
    'new_disc', (a.e ->> 'discount_percent')::numeric,
    'unit_price', coalesce(a.e ->> 'unit_price', b.e ->> 'unit_price')::numeric
  ) order by coalesce(a.e ->> 'medicine_name', b.e ->> 'medicine_name')), '[]'::jsonb)
  into v_changes
  from jsonb_array_elements(v_before -> 'items') b(e)
  full join jsonb_array_elements(v_after_items) a(e)
    on (a.e ->> 'sale_item_id') = (b.e ->> 'sale_item_id')
  where a.e is null
     or b.e is null
     or (a.e ->> 'quantity') <> (b.e ->> 'quantity')
     or (a.e ->> 'free_quantity') <> (b.e ->> 'free_quantity')
     or (a.e ->> 'discount_percent')::numeric <> (b.e ->> 'discount_percent')::numeric;

  v_revision := v_sale.edit_count + 1;

  insert into public.sale_revisions (
    store_id, sale_id, revision_no, edited_by, reason,
    before_total, after_total, before_amount_paid, after_amount_paid,
    changes, before_snapshot
  ) values (
    p_store_id, p_sale_id, v_revision, v_uid, trim(p_reason),
    v_sale.total, v_total, v_sale.amount_paid, p_amount_paid,
    v_changes, v_before
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    v_uid, p_store_id, 'sale.edit', p_sale_id::text,
    jsonb_build_object(
      'sale_number', v_sale.sale_number,
      'reason', trim(p_reason),
      'revision', v_revision,
      'before_total', v_sale.total,
      'after_total', v_total,
      'before_amount_paid', v_sale.amount_paid,
      'after_amount_paid', p_amount_paid
    )
  );

  return v_revision;
end;
$function$;

revoke all on function public.edit_sale(bigint, bigint, timestamptz, jsonb, numeric, numeric, text, text) from public, anon;
grant execute on function public.edit_sale(bigint, bigint, timestamptz, jsonb, numeric, numeric, text, text) to authenticated;
