-- Desktop app, owner visibility (2026-12-14):
-- 1. Each shop computer reports how many bills are waiting / refused and its app version
--    (sent with the 20-second connection check), so the owner's dashboard can say
--    "Counter computer 2: 5 bills waiting to send".
-- 2. Bills the server refused (bad data / not allowed) are reported here too, so the owner
--    sees them on the website instead of only on that one computer.

ALTER TABLE public.desktop_devices
  ADD COLUMN IF NOT EXISTS pending_bills integer NOT NULL DEFAULT 0 CHECK (pending_bills >= 0),
  ADD COLUMN IF NOT EXISTS refused_bills integer NOT NULL DEFAULT 0 CHECK (refused_bills >= 0),
  ADD COLUMN IF NOT EXISTS app_version text;

CREATE TABLE IF NOT EXISTS public.desktop_refused_bills (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store_id bigint NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE DEFAULT private.current_store_id(),
  device_id uuid REFERENCES public.desktop_devices(id) ON DELETE SET NULL,
  client_request_id uuid NOT NULL,
  invoice_no text NOT NULL,
  sold_at timestamptz NOT NULL,
  payable numeric(12, 2) NOT NULL,
  reason text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id),
  UNIQUE (store_id, client_request_id)
);

CREATE INDEX IF NOT EXISTS desktop_refused_bills_open_idx
  ON public.desktop_refused_bills (store_id, created_at DESC)
  WHERE resolved_at IS NULL;

ALTER TABLE public.desktop_refused_bills ENABLE ROW LEVEL SECURITY;

CREATE POLICY desktop_refused_bills_store_select ON public.desktop_refused_bills
  FOR SELECT TO authenticated
  USING (store_id = private.current_store_id());

CREATE POLICY desktop_refused_bills_store_insert ON public.desktop_refused_bills
  FOR INSERT TO authenticated
  WITH CHECK (store_id = private.current_store_id());

CREATE POLICY desktop_refused_bills_store_update ON public.desktop_refused_bills
  FOR UPDATE TO authenticated
  USING (store_id = private.current_store_id())
  WITH CHECK (store_id = private.current_store_id());
