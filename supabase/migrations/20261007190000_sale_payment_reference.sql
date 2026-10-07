-- Optional payment reference on a bill: the UPI transaction ID (UTR) or card
-- approval code the cashier types at checkout. Helps match the day's UPI/card
-- receipts with the bank statement and settles "I already paid" questions.
alter table public.sales add column if not exists payment_reference text;
alter table public.sales drop constraint if exists sales_payment_reference_len;
alter table public.sales add constraint sales_payment_reference_len
  check (payment_reference is null or length(payment_reference) <= 40);
