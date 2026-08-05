import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { OutstandingClient } from "./client";

export default async function OutstandingPage() {
  const t = await getTranslations("Reports");
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  let customersQuery = supabase
    .from("customers")
    .select("id, name, phone, credit_balance")
    .gt("credit_balance", 0)
    .order("credit_balance", { ascending: false });

  let suppliersQuery = supabase
    .from("suppliers")
    .select("id, name, phone, payable_balance")
    .gt("payable_balance", 0)
    .order("payable_balance", { ascending: false });

  if (profile?.store_id) {
    customersQuery = customersQuery.eq("store_id", profile.store_id);
    suppliersQuery = suppliersQuery.eq("store_id", profile.store_id);
  }

  const [
    { data: outstandingCustomers },
    { data: outstandingSuppliers },
  ] = await Promise.all([
    customersQuery,
    suppliersQuery,
  ]);

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro title="Outstanding" description="Track receivables from customers and payables to stockists" />

      <OutstandingClient
        outstandingCustomers={outstandingCustomers ?? []}
        outstandingSuppliers={outstandingSuppliers ?? []}
      />
    </div>
  );
}
