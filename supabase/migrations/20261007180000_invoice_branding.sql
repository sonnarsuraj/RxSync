-- Invoice branding: an uploaded logo and signature (cropped in the browser,
-- stored as small data URLs, like the payment QR image), and the watermark
-- choice. signature_url (a pasted web link) stays as a fallback for stores
-- that already set one.

alter table public.stores
  add column if not exists logo_image text,
  add column if not exists signature_image text,
  add column if not exists invoice_watermark text not null default 'name';

alter table public.stores drop constraint if exists stores_logo_image_format;
alter table public.stores add constraint stores_logo_image_format
  check (logo_image is null or (logo_image ~ '^data:image/(png|jpeg|webp);base64,' and length(logo_image) <= 300000));
alter table public.stores drop constraint if exists stores_signature_image_format;
alter table public.stores add constraint stores_signature_image_format
  check (signature_image is null or (signature_image ~ '^data:image/(png|webp);base64,' and length(signature_image) <= 200000));
alter table public.stores drop constraint if exists stores_invoice_watermark_check;
alter table public.stores add constraint stores_invoice_watermark_check
  check (invoice_watermark in ('name', 'logo', 'none'));
