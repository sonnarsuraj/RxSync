import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { PartyImportClient, type RecentImport } from "@/components/party-import-client";

// Bulk-add suppliers (with what the store already owes each one) from an Excel/CSV list.
// Owner / pharmacist only: the roles that may add suppliers.
export default async function ImportSuppliersPage() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) redirect("/dashboard/suppliers");
  const t = await getTranslations("SupplierImport");

  const supabase = await createClient();
  const { data: recent } = await supabase.rpc("import_batch_summaries", { p_kind: "suppliers" });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link
          href="/dashboard/suppliers"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("back")}
        </Link>
        <h1 className="font-heading text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <PartyImportClient kind="supplier" recentImports={(recent ?? []) as RecentImport[]} />
    </div>
  );
}
