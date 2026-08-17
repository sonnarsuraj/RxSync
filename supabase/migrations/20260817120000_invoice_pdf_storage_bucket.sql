-- Storage bucket for generated invoice PDFs, used by the "Share as PDF on
-- WhatsApp" flow on the customer detail page: the browser renders the
-- existing invoice page off-screen, snapshots it into a PDF client-side, and
-- uploads it here so a signed URL can be shared over WhatsApp's free
-- click-to-chat text link (wa.me only supports pre-filled text, never a real
-- file attachment — sharing a link to a hosted PDF is the achievable
-- equivalent without the paid WhatsApp Business Cloud API).
-- Not public — invoices carry real customer/financial data. Same
-- "{store_id}/{filename}" foldering + current_store_id() policy shape as the
-- existing 'feedback-attachments' bucket (20260806130000_feedback_module.sql).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'invoice-pdfs',
  'invoice-pdfs',
  false,
  10485760, -- 10MB, generous for a single invoice PDF (typically well under 1MB)
  array['application/pdf']
)
on conflict (id) do nothing;

create policy invoice_pdfs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'invoice-pdfs'
    and (storage.foldername(name))[1] = (select private.current_store_id())::text
  );

create policy invoice_pdfs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'invoice-pdfs'
    and (
      (storage.foldername(name))[1] = (select private.current_store_id())::text
      or (select private.is_platform_admin())
    )
  );
