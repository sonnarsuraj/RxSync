-- One home for the GST pricing-era cutover (2026-07-16 00:00 UTC) on the SQL side.
--
-- Before: three functions each carried the date as a literal, in two different forms:
--   create_sale_return / edit_sale:  sale_date < '2026-07-16'::date   (a DATE, read in the SESSION time zone)
--   daily_summary_data:              timestamptz '2026-07-16 00:00:00+00'
-- They only agreed because the database time zone is UTC. The TS side (lib/gst-calculations.ts,
-- PRICING_FORMULA_CUTOVER = 2026-07-16T00:00:00Z) is UTC too.
--
-- After: private.pricing_era_cutover() / private.is_old_pricing_era(ts), explicit UTC, so the rule can no longer
-- drift between functions or shift if a session time zone ever changes. Behaviour today is identical:
-- DB TimeZone = UTC, no role overrides it, and no bill exists within 6 hours of the cutover (checked 2026-11-18).
--
-- The three function bodies below are the LIVE definitions (pg_get_functiondef, 2026-11-18) with only the
-- cutover expression replaced (one occurrence each). CREATE OR REPLACE keeps owner, grants and SECURITY DEFINER.

create or replace function private.pricing_era_cutover()
returns timestamptz
language sql
immutable
parallel safe
set search_path = ''
as $$ select timestamptz '2026-07-16 00:00:00+00' $$;

comment on function private.pricing_era_cutover() is
  'GST pricing-era cutover. Sales before it stored unit_price EXCLUSIVE of GST; from it on, INCLUSIVE. Mirror of PRICING_FORMULA_CUTOVER in src/lib/gst-calculations.ts.';

create or replace function private.is_old_pricing_era(p_at timestamptz)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select p_at < private.pricing_era_cutover() $$;

comment on function private.is_old_pricing_era(timestamptz) is
  'True for a sale made before the reverse-GST create_sale (unit_price exclusive of GST). Mirror of isOldPricingEra() in src/lib/gst-calculations.ts.';

-- Only called from SECURITY DEFINER functions owned by postgres; nobody else needs them.
revoke all on function private.pricing_era_cutover() from public, anon, authenticated;
revoke all on function private.is_old_pricing_era(timestamptz) from public, anon, authenticated;

-- public.create_sale_return(bigint,bigint,jsonb,text): v_sale_date < '2026-07-16'::date  ->  private.is_old_pricing_era(v_sale_date)
CREATE OR REPLACE FUNCTION public.create_sale_return(p_store_id bigint, p_sale_id bigint, p_items jsonb, p_reason text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller_store_id bigint;
  v_sale_customer_id bigint;
  v_sale_date timestamptz;
  v_sale_total numeric(12,2);
  v_sale_discount_amount numeric(12,2);
  v_is_old_era boolean;
  v_discount_ratio numeric;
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
  v_gst_percent numeric(5,2);
  v_already_returned integer;
  v_raw_taxable numeric(12,2);
  v_raw_full_value numeric(12,2);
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

  select customer_id, sale_date, total, discount_amount
  into v_sale_customer_id, v_sale_date, v_sale_total, v_sale_discount_amount
  from public.sales
  where id = p_sale_id and store_id = p_store_id;

  if not found then
    raise exception 'sale % not found for this store', p_sale_id;
  end if;

  v_is_old_era := private.is_old_pricing_era(v_sale_date);
  v_discount_ratio := case
    when (v_sale_total + v_sale_discount_amount) > 0
    then v_sale_discount_amount / (v_sale_total + v_sale_discount_amount)
    else 0
  end;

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

    -- Lock this line before checking how much of it has already been
    -- returned, so a concurrent return against the same line serializes
    -- instead of racing on a stale already-returned sum.
    select medicine_id, batch_id, quantity, free_quantity, unit_price, discount_percent, gst_percent
    into v_medicine_id, v_batch_id, v_orig_quantity, v_orig_free_quantity, v_unit_price, v_discount_percent, v_gst_percent
    from public.sale_items
    where id = v_sale_item_id and sale_id = p_sale_id
    for update;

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

    if v_is_old_era then
      v_raw_taxable := v_orig_quantity * v_unit_price * (1 - v_discount_percent / 100);
      v_raw_full_value := v_raw_taxable * (1 + v_gst_percent / 100);
    else
      v_raw_full_value := v_orig_quantity * v_unit_price * (1 - v_discount_percent / 100);
    end if;

    v_line_refund := round(
      (v_quantity::numeric / (v_orig_quantity + v_orig_free_quantity))
      * (v_raw_full_value * (1 - v_discount_ratio)),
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
$function$;

-- public.daily_summary_data(bigint,timestamptz,timestamptz): timestamptz '2026-07-16 00:00:00+00'  ->  private.pricing_era_cutover()
CREATE OR REPLACE FUNCTION public.daily_summary_data(p_store_id bigint, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cutover constant timestamptz := private.pricing_era_cutover();
  v_sales jsonb;
  v_items jsonb;
  v_modes jsonb;
  v_top jsonb;
  v_team jsonb;
  v_peak jsonb;
  v_biggest jsonb;
  v_customers jsonb;
  v_prev_day jsonb;
  v_prev_week jsonb;
  v_month jsonb;
  v_collected numeric;
  v_returns jsonb;
  v_cancelled jsonb;
  v_expenses numeric;
  v_low jsonb;
  v_expiring jsonb;
  v_expired_count int;
  v_month_start timestamptz := date_trunc('month', p_from at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
begin
  -- Headline numbers
  select jsonb_build_object(
    'count', count(*),
    'total', coalesce(sum(total), 0),
    'paid', coalesce(sum(least(amount_paid, total)), 0),
    'udhaar', coalesce(sum(greatest(total - amount_paid, 0)), 0),
    'discount', coalesce(sum(discount_amount), 0),
    'gst', coalesce(sum(cgst_amount + sgst_amount + igst_amount), 0)
  )
  into v_sales
  from public.sales
  where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to;

  -- Line level: units, profit
  with li as (
    select
      si.quantity,
      coalesce(si.free_quantity, 0) as free_qty,
      case when sa.sale_date < v_cutover
        then si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100)
        else si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100) / (1 + coalesce(si.gst_percent, 0) / 100)
      end as taxable,
      (si.quantity + coalesce(si.free_quantity, 0)) * coalesce(mb.purchase_price, 0) as cost
    from public.sale_items si
    join public.sales sa on sa.id = si.sale_id
    left join public.medicine_batches mb on mb.id = si.batch_id
    where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
  )
  select jsonb_build_object(
    'units', coalesce(sum(quantity), 0),
    'free_units', coalesce(sum(free_qty), 0),
    'taxable', coalesce(sum(taxable), 0),
    'cost', coalesce(sum(cost), 0),
    'profit', coalesce(sum(taxable - cost), 0)
  )
  into v_items
  from li;

  -- Payment split (same rule as Daily Collection: a bill counts under its mode)
  select coalesce(jsonb_agg(jsonb_build_object('mode', mode, 'count', n, 'total', amt) order by amt desc), '[]'::jsonb)
  into v_modes
  from (
    select payment_mode::text as mode, count(*) as n, sum(total) as amt
    from public.sales
    where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to
    group by payment_mode
  ) m;

  -- Top 5 medicines by amount
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'free', free_qty, 'amount', amount) order by amount desc), '[]'::jsonb)
  into v_top
  from (
    select
      md.name,
      sum(si.quantity) as qty,
      sum(coalesce(si.free_quantity, 0)) as free_qty,
      sum(case when sa.sale_date < v_cutover
        then si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100) * (1 + coalesce(si.gst_percent, 0) / 100)
        else si.quantity * si.unit_price * (1 - coalesce(si.discount_percent, 0) / 100)
      end) as amount
    from public.sale_items si
    join public.sales sa on sa.id = si.sale_id
    join public.medicines md on md.id = si.medicine_id
    where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
    group by md.id, md.name
    order by amount desc
    limit 5
  ) t;

  -- Who billed
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'count', n, 'total', amt) order by amt desc), '[]'::jsonb)
  into v_team
  from (
    select coalesce(pr.full_name, 'Team member') as name, count(*) as n, sum(sa.total) as amt
    from public.sales sa
    left join public.profiles pr on pr.id = sa.user_id
    where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
    group by sa.user_id, pr.full_name
  ) tm;

  -- Busiest hour (IST)
  select jsonb_build_object('hour', h, 'count', n, 'total', amt)
  into v_peak
  from (
    select extract(hour from sale_date at time zone 'Asia/Kolkata')::int as h, count(*) as n, sum(total) as amt
    from public.sales
    where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to
    group by 1
    order by n desc, amt desc
    limit 1
  ) pk;

  -- Biggest bill
  select jsonb_build_object('number', sa.sale_number, 'total', sa.total, 'customer', c.name)
  into v_biggest
  from public.sales sa
  left join public.customers c on c.id = sa.customer_id
  where sa.store_id = p_store_id and sa.status = 'completed' and sa.sale_date >= p_from and sa.sale_date < p_to
  order by sa.total desc
  limit 1;

  -- Customers
  select jsonb_build_object(
    'unique', (select count(distinct customer_id) from public.sales
               where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to and customer_id is not null),
    'walk_in', (select count(*) from public.sales
                where store_id = p_store_id and status = 'completed' and sale_date >= p_from and sale_date < p_to and customer_id is null),
    'new', (select count(*) from public.customers where store_id = p_store_id and created_at >= p_from and created_at < p_to)
  )
  into v_customers;

  -- Same window yesterday and same weekday last week, month to date
  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_prev_day
  from public.sales
  where store_id = p_store_id and status = 'completed'
    and sale_date >= p_from - interval '1 day' and sale_date < p_to - interval '1 day';

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_prev_week
  from public.sales
  where store_id = p_store_id and status = 'completed'
    and sale_date >= p_from - interval '7 days' and sale_date < p_to - interval '7 days';

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_month
  from public.sales
  where store_id = p_store_id and status = 'completed' and sale_date >= v_month_start and sale_date < p_to;

  -- Money in / out. Recovered udhaar = standalone payments, net of any payment
  -- reversal (an 'adjustment' linked by reversal_of) made in the same window.
  select coalesce(sum(-amount), 0)
  into v_collected
  from public.customer_credit_transactions
  where store_id = p_store_id
    and created_at >= p_from and created_at < p_to
    and (type = 'payment' or (type = 'adjustment' and reversal_of is not null));

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total_refund), 0))
  into v_returns
  from public.sale_returns
  where store_id = p_store_id and return_date >= p_from and return_date < p_to;

  select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0))
  into v_cancelled
  from public.sales
  where store_id = p_store_id and status = 'cancelled' and cancelled_at >= p_from and cancelled_at < p_to;

  select coalesce(sum(amount), 0)
  into v_expenses
  from public.expenses
  where store_id = p_store_id and expense_date >= p_from and expense_date < p_to;

  -- Needs attention: low stock, exactly the app's Low Stock report (v_low_stock),
  -- so the count in the email matches what the owner sees after clicking through.
  with low as (
    select name, total_quantity_on_hand as qty, reorder_level
    from public.v_low_stock
    where store_id = p_store_id
  )
  select jsonb_build_object(
    'count', (select count(*) from low),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'reorder', reorder_level) order by qty asc, name)
                       from (select * from low order by qty asc, name limit 5) l), '[]'::jsonb)
  )
  into v_low;

  -- Expiring within 30 days, still in stock
  with exp as (
    select md.name, mb.batch_no, mb.expiry_date, mb.quantity_on_hand
    from public.medicine_batches mb
    join public.medicines md on md.id = mb.medicine_id
    where mb.store_id = p_store_id
      and mb.quantity_on_hand > 0
      and mb.expiry_date >= (p_to at time zone 'Asia/Kolkata')::date
      and mb.expiry_date <= (p_to at time zone 'Asia/Kolkata')::date + 30
  )
  select jsonb_build_object(
    'count', (select count(*) from exp),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'batch', batch_no, 'expiry', expiry_date, 'qty', quantity_on_hand) order by expiry_date, name)
                       from (select * from exp order by expiry_date, name limit 5) e), '[]'::jsonb)
  )
  into v_expiring;

  select count(*)
  into v_expired_count
  from public.medicine_batches
  where store_id = p_store_id and quantity_on_hand > 0 and expiry_date < (p_to at time zone 'Asia/Kolkata')::date;

  return jsonb_build_object(
    'sales', v_sales,
    'items', v_items,
    'modes', v_modes,
    'top', v_top,
    'team', v_team,
    'peak', v_peak,
    'biggest', v_biggest,
    'customers', v_customers,
    'prev_day', v_prev_day,
    'prev_week', v_prev_week,
    'month', v_month,
    'collected', v_collected,
    'returns', v_returns,
    'cancelled', v_cancelled,
    'expenses', v_expenses,
    'low_stock', v_low,
    'expiring', v_expiring,
    'expired_count', v_expired_count
  );
end;
$function$;

-- public.edit_sale(bigint,bigint,timestamptz,jsonb,numeric,numeric,text,text): v_sale.sale_date < '2026-07-16'::date  ->  private.is_old_pricing_era(v_sale.sale_date)
CREATE OR REPLACE FUNCTION public.edit_sale(p_store_id bigint, p_sale_id bigint, p_expected_updated_at timestamp with time zone, p_items jsonb, p_discount_amount numeric, p_amount_paid numeric, p_reason text, p_prescription_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_reason text;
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

  -- trim() only strips spaces; a tab/newline-only reason must count as blank.
  if p_reason is null or p_reason !~ '\S' then
    raise exception 'a reason is required to edit a bill';
  end if;
  v_reason := btrim(p_reason, E' \t\r\n');

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'sale must have at least one item';
  end if;

  if p_discount_amount is null or p_discount_amount < 0 then
    raise exception 'discount cannot be negative';
  end if;

  if p_amount_paid is null or p_amount_paid < 0 then
    raise exception 'amount paid cannot be negative';
  end if;

  -- Postgres sorts NaN above every number, so NaN passes every "> x" /
  -- "< 0" check above and would land in the Udhaar ledger. Reject NaN and
  -- Infinity explicitly (both fail "< 1e12").
  if not (p_discount_amount < 1e12) then
    raise exception 'discount must be a valid amount';
  end if;

  if not (p_amount_paid < 1e12) then
    raise exception 'amount paid must be a valid amount';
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

  if private.is_old_pricing_era(v_sale.sale_date) then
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
    p_store_id, p_sale_id, v_revision, v_uid, v_reason,
    v_sale.total, v_total, v_sale.amount_paid, p_amount_paid,
    v_changes, v_before
  );

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values (
    v_uid, p_store_id, 'sale.edit', p_sale_id::text,
    jsonb_build_object(
      'sale_number', v_sale.sale_number,
      'reason', v_reason,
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
