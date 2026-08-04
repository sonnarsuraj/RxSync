import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { OutstandingClient } from "./client";

export default async function OutstandingPage() {
  const t = await getTranslations("Reports");
  const supabase = await createClient();

  const [
    { data: outstandingCustomers },
    { data: outstandingSuppliers },
  ] = await Promise.all([
    supabase
      .from("customers")
      .select("id, name, phone, credit_balance")
      .gt("credit_balance", 0)
      .order("credit_balance", { ascending: false }),
    supabase
      .from("suppliers")
      .select("id, name, phone, payable_balance")
      .gt("payable_balance", 0)
      .order("payable_balance", { ascending: false }),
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
