-- Payment QR: "smart" (upi_qr_mode = 'always') becomes the default. The QR
-- prints on every bill, but the amount is filled in only when money is due,
-- or when a UPI bill is being paid at the counter right now; paid bills show
-- "Paid, thank you" with a plain QR. 'due' remains as the opt-in
-- "only bills with money due". The feature shipped hours earlier with 'due' as
-- the default, so every store still on that default moves to the new one.

alter table public.stores alter column upi_qr_mode set default 'always';

-- Bypass the payment-QR guard for this one-off data change (audited below).
select set_config('rxsync.payment_qr_rpc', 'on', true);
update public.stores set upi_qr_mode = 'always' where upi_qr_mode = 'due';

insert into public.audit_logs (action, details)
values ('admin.payment_qr_default_smart', jsonb_build_object('note', 'all stores moved to smart payment QR default'));
