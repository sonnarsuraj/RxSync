import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentProfile } from "@/lib/auth/get-profile";

export default async function DashboardPage() {
  const t = await getTranslations("Dashboard");
  const profile = await getCurrentProfile();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {t("welcomeTitle", { name: profile?.full_name ?? "" })}
        </h1>
        <p className="text-sm text-muted-foreground">{t("welcomeSubtitle")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("comingSoonTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            <li>{t("comingSoonInventory")}</li>
            <li>{t("comingSoonBilling")}</li>
            <li>{t("comingSoonCustomers")}</li>
            <li>{t("comingSoonPurchases")}</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
