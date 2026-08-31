import { getTranslations } from "next-intl/server";
import { Store, IndianRupee } from "lucide-react";
import { AddStoreForm } from "../add-store-form";
import { StoreListClient, type AdminStore } from "../store-list-client";
import { PageIntro } from "@/components/page-intro";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function AdminStoresPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const { data: storesData } = await supabase
    .from("stores")
    .select("id, name, plan, subscription_status, is_active, created_at, gstin, phone, address, trial_ends_at")
    .order("created_at", { ascending: false });

  // Owner name/email for each store — profiles has the name, but email only lives in
  // auth.users, reachable only through the admin API (not a plain PostgREST table),
  // so this is a small number of getUserById calls rather than one join.
  const admin = createAdminClient();
  const { data: ownerProfiles } = await admin
    .from("profiles")
    .select("id, store_id, full_name")
    .eq("role", "owner");

  const ownerByStoreId = new Map<number, { name: string; email: string | null }>();
  if (ownerProfiles?.length) {
    const emails = await Promise.all(
      ownerProfiles.map((p) => admin.auth.admin.getUserById(p.id)),
    );
    ownerProfiles.forEach((p, i) => {
      if (p.store_id) {
        ownerByStoreId.set(p.store_id, {
          name: p.full_name,
          email: emails[i].data.user?.email ?? null,
        });
      }
    });
  }

  const stores = (storesData || []).map((s) => ({
    ...s,
    owner_name: ownerByStoreId.get(s.id)?.name ?? null,
    owner_email: ownerByStoreId.get(s.id)?.email ?? null,
  })) as AdminStore[];

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Store Directory"
        description="Manage all pharmacies on your platform."
        action={<AddStoreForm />}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-primary" />
            {t("directoryTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <StoreListClient initialStores={stores} />
        </CardContent>
      </Card>
    </div>
  );
}
