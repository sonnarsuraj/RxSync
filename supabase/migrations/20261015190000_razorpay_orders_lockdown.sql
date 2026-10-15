-- razorpay_orders is written only by the server (service role) and read only by platform admins (RLS policy).
-- Supabase's default grants also gave anon/authenticated full table privileges; RLS already blocked them, this
-- removes the privileges as well so a future policy mistake can't expose order rows.
revoke all on public.razorpay_orders from anon, authenticated;
grant select on public.razorpay_orders to authenticated;
