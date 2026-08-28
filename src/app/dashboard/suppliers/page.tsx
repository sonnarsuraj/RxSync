import { getTranslations } from "next-intl/server";
import { SupplierFormDialog } from "./supplier-form-dialog";
import { SuppliersClient } from "./suppliers-client";
import { PageIntro } from "@/components/page-intro";
import { Button } from "@/components/ui/button";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";

export default async function SuppliersPage() {
  const t = await getTranslations("Suppliers");
  const profile = await getCurrentProfile();
  const canEdit = profile ? canEditInventory(profile.role) : false;

  const supabase = await createClient();
  let query = supabase
    .from("suppliers")
    .select("id, name, contact_person, phone, gst_no, address, payable_balance")
    .order("name");

  if (profile?.store_id) {
    query = query.eq("store_id", profile.store_id);
  }

  const { data: suppliers } = await query;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title={t("title")}
        description={t("subtitle")}
        action={canEdit ? <SupplierFormDialog trigger={<Button>{t("addSupplier")}</Button>} /> : null}
      />

      <SuppliersClient suppliers={suppliers ?? []} canEdit={canEdit} />
    </div>
  );
}
