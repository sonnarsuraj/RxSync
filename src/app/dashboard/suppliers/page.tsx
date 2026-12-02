import { getTranslations } from "next-intl/server";
import { SupplierFormDialog } from "./supplier-form-dialog";
import { SuppliersClient } from "./suppliers-client";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import Link from "next/link";
import { Upload } from "lucide-react";

export default async function SuppliersPage() {
  const t = await getTranslations("Suppliers");
  const tOb = await getTranslations("OpeningBalances");
  const tReturn = await getTranslations("SupplierReturn");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  // Read page by page: PostgREST caps one request at 1000 rows.
  const { data: suppliers } = await fetchAllRows((from, to) => {
    let query = supabase
      .from("suppliers")
      .select("id, name, contact_person, phone, gst_no, address, payable_balance")
      .order("name")
      .order("id");
    if (profile?.store_id) query = query.eq("store_id", profile.store_id);
    return query.range(from, to);
  });

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={
          canEdit ? (
            <>
              <Button variant="outline" render={<Link href="/dashboard/suppliers/return" />} nativeButton={false}>
                {tReturn("title")}
              </Button>
              <Button variant="ghost" render={<Link href="/dashboard/suppliers/opening-balances" />} nativeButton={false}>
                {tOb("linkSupplier")}
              </Button>
              <Button variant="outline" render={<Link href="/dashboard/suppliers/import" />} nativeButton={false}>
                <Upload className="h-4 w-4" />
                {t("importSuppliers")}
              </Button>
              <SupplierFormDialog allowOpeningBalance trigger={<Button>{t("addSupplier")}</Button>} />
            </>
          ) : null
        }
      />

      <SuppliersClient suppliers={suppliers ?? []} canEdit={canEdit} />
    </div>
  );
}
