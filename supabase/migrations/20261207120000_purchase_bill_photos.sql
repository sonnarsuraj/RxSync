-- Attach original supplier bill photos / PDFs to a purchase (NOT YET APPLIED).
-- Private bucket `purchase-bills`, path `<store_id>/<purchase_id>/<n>.jpg|pdf`, RLS scoped by store folder.

insert into storage.buckets (id, name, public)
values ('purchase-bills', 'purchase-bills', false)
on conflict (id) do nothing;

alter table public.purchases
  add column if not exists bill_files text[] not null default '{}'::text[];

comment on column public.purchases.bill_files is 'Storage object paths inside the private purchase-bills bucket (<store_id>/<purchase_id>/<file>).';

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'purchase_bills_select_own_store'
  ) then
    create policy purchase_bills_select_own_store on storage.objects
      for select to authenticated
      using (
        bucket_id = 'purchase-bills'
        and (storage.foldername(name))[1] = (select private.current_store_id()::text)
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'purchase_bills_insert_own_store'
  ) then
    create policy purchase_bills_insert_own_store on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'purchase-bills'
        and (storage.foldername(name))[1] = (select private.current_store_id()::text)
        and (select private.can_edit_inventory())
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'purchase_bills_delete_own_store'
  ) then
    create policy purchase_bills_delete_own_store on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'purchase-bills'
        and (storage.foldername(name))[1] = (select private.current_store_id()::text)
        and (select private.can_edit_inventory())
      );
  end if;
end $$;

notify pgrst, 'reload schema';
