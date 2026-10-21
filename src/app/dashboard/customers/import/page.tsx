import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { getCurrentProfile, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { PartyImportClient, type RecentImport } from "@/components/party-import-client";

// Bulk-add customers (with their old udhaar as an opening balance) from an Excel/CSV register.
// Owner / pharmacist / accountant only: it can create balances, which staff cannot.
export default async function ImportCustomersPage() {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canSetOpeningBalance(profile.role)) redirect("/dashboard/customers");
  const t = await getTranslations("CustomerImport");

  // The last few imports, so one that went wrong can be undone later.
  const supabase = await createClient();
  const { data: recent } = await supabase.rpc("import_batch_summaries", { p_kind: "customers" });

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link
          href="/dashboard/customers"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("back")}
        </Link>
        <h1 className="font-heading text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <PartyImportClient kind="customer" recentImports={(recent ?? []) as RecentImport[]} />
    </div>
  );
}
