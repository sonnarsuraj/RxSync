ALTER TABLE stores 
ADD COLUMN invoice_title text DEFAULT 'TAX INVOICE',
ADD COLUMN invoice_footer_text text DEFAULT 'Thank you for your business!',
ADD COLUMN invoice_notes text DEFAULT 'This is a computer generated invoice and does not require a signature.';
