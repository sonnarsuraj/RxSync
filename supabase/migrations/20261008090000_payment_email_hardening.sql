-- Hardening found by the 2026-10-08 negative-test pass. The app's own screens
-- never send these values, but the database must refuse them on its own.
--
-- 1. set_store_payment_qr: validate AFTER trimming (a blank UPI ID used to slip
--    past the "payment code needs its UPI ID" check), and require the code to
--    pay exactly that UPI ID, with a single payee field (a QR carrying two `pa`
--    values could show the owner one ID while customers' apps pay another).
-- 2. update_my_email_settings: a real email shape (no <, >, quotes...).
-- 3. store_email_settings.send_time: Postgres accepts '24:00'; refuse it.

create or replace function public.set_store_payment_qr(
  p_vpa text,
  p_payee_name text,
  p_payload text,
  p_signed boolean,
  p_image text,
  p_mode text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id bigint;
  v_role text;
  v_old record;
  v_vpa text := nullif(btrim(p_vpa), '');
  v_payload text := nullif(btrim(p_payload), '');
begin
  select store_id, role::text into v_store_id, v_role
  from public.profiles
  where id = (select auth.uid()) and is_active;
  if v_store_id is null or v_role <> 'owner' then
    raise exception 'only the store owner can change the payment QR' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('due', 'always') then
    raise exception 'invalid mode';
  end if;
  if v_payload is not null then
    if v_vpa is null then
      raise exception 'a UPI code needs its UPI ID';
    end if;
    if regexp_count(v_payload, '(^|[?&])pa=', 1, 'i') <> 1 then
      raise exception 'the UPI code must name exactly one payee';
    end if;
    if position(lower('pa=' || v_vpa) in lower(v_payload)) = 0
       and position(lower('pa=' || replace(v_vpa, '@', '%40')) in lower(v_payload)) = 0 then
      raise exception 'the UPI code does not pay the confirmed UPI ID';
    end if;
  elsif v_vpa is not null then
    raise exception 'a UPI ID needs its payment code';
  end if;

  select upi_vpa, upi_qr_image is not null as had_image into v_old from public.stores where id = v_store_id;

  perform set_config('rxsync.payment_qr_rpc', 'on', true);
  update public.stores
  set upi_vpa = v_vpa,
      upi_payee_name = nullif(btrim(left(p_payee_name, 100)), ''),
      upi_qr_payload = v_payload,
      upi_qr_signed = coalesce(p_signed, false),
      upi_qr_image = case when v_vpa is null then p_image else null end,
      upi_qr_mode = p_mode,
      updated_at = now()
  where id = v_store_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), v_store_id, 'store.payment_qr_updated', v_store_id::text,
          jsonb_build_object(
            'old_upi', v_old.upi_vpa, 'new_upi', v_vpa,
            'image', v_vpa is null and p_image is not null,
            'removed', v_vpa is null and p_image is null,
            'mode', p_mode));
end;
$$;

create or replace function public.update_my_email_settings(
  p_enabled boolean,
  p_extra_recipients text[],
  p_language text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id bigint;
  v_role text;
  v_clean text[];
begin
  select store_id, role::text into v_store_id, v_role
  from public.profiles
  where id = (select auth.uid()) and is_active;

  if v_store_id is null or v_role <> 'owner' then
    raise exception 'only the store owner can change email reports' using errcode = '42501';
  end if;
  if p_language is null or p_language not in ('en', 'hi', 'mr') then
    raise exception 'unsupported language';
  end if;

  select coalesce(array_agg(distinct e), '{}')
  into v_clean
  from (
    select lower(btrim(x)) as e
    from unnest(coalesce(p_extra_recipients, '{}')) as x
    where btrim(x) <> ''
  ) s;

  if cardinality(v_clean) > 3 then
    raise exception 'at most 3 extra email addresses';
  end if;
  if exists (
    select 1 from unnest(v_clean) e
    where e !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' or length(e) > 254
  ) then
    raise exception 'invalid email address';
  end if;

  insert into public.store_email_settings (store_id, daily_summary_enabled, extra_recipients, language, updated_at)
  values (v_store_id, p_enabled, v_clean, p_language, now())
  on conflict (store_id) do update
    set daily_summary_enabled = excluded.daily_summary_enabled,
        extra_recipients = excluded.extra_recipients,
        language = excluded.language,
        updated_at = now();

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), v_store_id, 'email_settings.updated', v_store_id::text,
          jsonb_build_object('enabled', p_enabled, 'recipients', cardinality(v_clean), 'language', p_language));
end;
$$;

alter table public.store_email_settings drop constraint if exists store_email_settings_send_time_step;
alter table public.store_email_settings add constraint store_email_settings_send_time_step check (
  send_time < time '24:00'
  and extract(second from send_time) = 0
  and (extract(minute from send_time))::int % 15 = 0
);
