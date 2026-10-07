-- Invoice compliance: Drug Licence numbers and IGST for interstate sales.
--
-- IGST: a sale is interstate when both the store and the customer have a GSTIN
-- and their state codes (first two digits) differ, e.g. a Maharashtra (27)
-- stockist billing a Goa (30) retailer. Interstate tax is IGST, not CGST+SGST.
-- Over-the-counter sales to customers without a GSTIN stay intrastate (place
-- of supply = the store).
--
-- Rather than touching create_sale / update_sale_payment, a BEFORE trigger on
-- sales moves the tax between CGST+SGST and IGST whenever the customer or the
-- tax changes. The total tax and the grand total never change, only the split.
-- Bills already issued are never touched (the trigger only runs on writes, and
-- the customer's GSTIN at billing time is what counts).

alter table public.stores add column if not exists drug_license_no text;
alter table public.customers add column if not exists drug_license_no text;
alter table public.stores drop constraint if exists stores_drug_license_len;
alter table public.stores add constraint stores_drug_license_len check (drug_license_no is null or length(drug_license_no) <= 120);
alter table public.customers drop constraint if exists customers_drug_license_len;
alter table public.customers add constraint customers_drug_license_len check (drug_license_no is null or length(drug_license_no) <= 120);

alter table public.sales add column if not exists igst_amount numeric(12, 2) not null default 0;

-- Two-digit GST state code from a GSTIN (null when it isn't a valid GSTIN shape).
create or replace function private.gstin_state(p_gstin text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when upper(regexp_replace(coalesce(p_gstin, ''), '\s', '', 'g')) ~ '^[0-9]{2}[A-Z0-9]{13}$'
      then left(upper(regexp_replace(p_gstin, '\s', '', 'g')), 2)
  end;
$$;

create or replace function private.apply_place_of_supply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tax numeric := coalesce(new.cgst_amount, 0) + coalesce(new.sgst_amount, 0) + coalesce(new.igst_amount, 0);
  v_store_state text;
  v_customer_state text;
begin
  select private.gstin_state(gstin) into v_store_state from public.stores where id = new.store_id;
  if new.customer_id is not null then
    select private.gstin_state(gst_number) into v_customer_state from public.customers where id = new.customer_id;
  end if;

  if v_store_state is not null and v_customer_state is not null and v_store_state <> v_customer_state then
    new.igst_amount := round(v_tax, 2);
    new.cgst_amount := 0;
    new.sgst_amount := 0;
  elsif coalesce(new.igst_amount, 0) <> 0 then
    -- Back to intrastate (e.g. the bill was moved to a local customer):
    -- split the same total tax evenly again.
    new.cgst_amount := round(v_tax / 2, 2);
    new.sgst_amount := round(v_tax, 2) - round(v_tax / 2, 2);
    new.igst_amount := 0;
  end if;
  return new;
end;
$$;

drop trigger if exists sales_apply_place_of_supply on public.sales;
create trigger sales_apply_place_of_supply
  before insert or update of customer_id, cgst_amount, sgst_amount, igst_amount on public.sales
  for each row execute function private.apply_place_of_supply();

-- The nightly sales email's "GST collected" must include IGST too.
create or replace function public.daily_summary_data(p_store_id bigint, p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cutover constant timestamptz := timestamptz '2026-07-16 00:00:00+00';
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
$$;
