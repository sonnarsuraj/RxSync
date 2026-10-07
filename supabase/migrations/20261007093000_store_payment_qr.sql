-- Payment QR on invoices / thermal receipts.
--
-- The owner uploads a photo of their Paytm/PhonePe/GPay standee; the browser
-- reads the UPI code out of it, and RxSync prints a fresh QR with the amount
-- due pre-filled. If the code can't be read, the owner crops the QR and that
-- image is printed as-is (no amount).
--
-- This decides where customers' money goes, so: owner-only, through one RPC
-- that writes an audit row with the old and new payee (a staff member must not
-- be able to quietly swap in their own UPI ID).

alter table public.stores
  add column if not exists upi_vpa text,
  add column if not exists upi_payee_name text,
  add column if not exists upi_qr_payload text,
  add column if not exists upi_qr_signed boolean not null default false,
  add column if not exists upi_qr_image text,
  add column if not exists upi_qr_mode text not null default 'due';

alter table public.stores drop constraint if exists stores_upi_qr_mode_check;
alter table public.stores add constraint stores_upi_qr_mode_check check (upi_qr_mode in ('due', 'always'));
alter table public.stores drop constraint if exists stores_upi_vpa_format;
alter table public.stores add constraint stores_upi_vpa_format
  -- (Postgres caps regex repeat counts at 255, so the length is checked separately.)
  check (upi_vpa is null or (upi_vpa ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9]{2,64}$' and length(upi_vpa) <= 320));
alter table public.stores drop constraint if exists stores_upi_qr_payload_format;
alter table public.stores add constraint stores_upi_qr_payload_format
  check (upi_qr_payload is null or (upi_qr_payload ~* '^upi://pay\?' and length(upi_qr_payload) <= 1024));
-- A cropped QR image is ~10-40 KB as a data URL; cap it so a stray photo can't bloat the row.
alter table public.stores drop constraint if exists stores_upi_qr_image_format;
alter table public.stores add constraint stores_upi_qr_image_format
  check (upi_qr_image is null or (upi_qr_image ~ '^data:image/(png|jpeg|webp);base64,' and length(upi_qr_image) <= 300000));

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
begin
  select store_id, role::text into v_store_id, v_role
  from public.profiles
  where id = (select auth.uid()) and is_active;
  if v_store_id is null or v_role <> 'owner' then
    raise exception 'only the store owner can change the payment QR' using errcode = '42501';
  end if;
  if p_mode not in ('due', 'always') then
    raise exception 'invalid mode';
  end if;
  -- Either a readable UPI code (vpa [+ payload]) or a cropped image, or nothing (= remove).
  if p_payload is not null and p_vpa is null then
    raise exception 'a UPI code needs its UPI ID';
  end if;

  select upi_vpa, upi_qr_image is not null as had_image into v_old from public.stores where id = v_store_id;

  -- Lets the guard trigger below know this change came through here (audited).
  perform set_config('rxsync.payment_qr_rpc', 'on', true);
  update public.stores
  set upi_vpa = nullif(btrim(p_vpa), ''),
      upi_payee_name = nullif(btrim(left(p_payee_name, 100)), ''),
      upi_qr_payload = nullif(btrim(p_payload), ''),
      upi_qr_signed = coalesce(p_signed, false),
      upi_qr_image = case when p_vpa is null then p_image else null end,
      upi_qr_mode = p_mode,
      updated_at = now()
  where id = v_store_id;

  insert into public.audit_logs (actor_id, store_id, action, target_id, details)
  values ((select auth.uid()), v_store_id, 'store.payment_qr_updated', v_store_id::text,
          jsonb_build_object(
            'old_upi', v_old.upi_vpa, 'new_upi', nullif(btrim(p_vpa), ''),
            'image', p_vpa is null and p_image is not null,
            'removed', p_vpa is null and p_image is null,
            'mode', p_mode));
end;
$$;

-- The owner's own UPDATE policy on stores would otherwise let the payment
-- columns change without the audit row (and without the app's email alert).
-- Only set_store_payment_qr (or a platform admin) may change them.
create or replace function private.guard_store_payment_qr()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.upi_vpa, new.upi_payee_name, new.upi_qr_payload, new.upi_qr_signed, new.upi_qr_image, new.upi_qr_mode)
     is distinct from
     (old.upi_vpa, old.upi_payee_name, old.upi_qr_payload, old.upi_qr_signed, old.upi_qr_image, old.upi_qr_mode)
     and coalesce(current_setting('rxsync.payment_qr_rpc', true), '') <> 'on'
     and not coalesce((select private.is_platform_admin()), false)
  then
    raise exception 'the payment QR can only be changed from Settings (set_store_payment_qr)' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists stores_guard_payment_qr on public.stores;
create trigger stores_guard_payment_qr
  before update on public.stores
  for each row execute function private.guard_store_payment_qr();

revoke all on function public.set_store_payment_qr(text, text, text, boolean, text, text) from public, anon;
grant execute on function public.set_store_payment_qr(text, text, text, boolean, text, text) to authenticated;
