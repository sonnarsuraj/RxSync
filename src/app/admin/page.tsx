import { getTranslations } from "next-intl/server";
import { Activity, Building2, Store, Zap } from "lucide-react";
import { AddStoreForm } from "./add-store-form";
import { StoreRowActions } from "./store-row-actions";
import { MetricCard } from "@/components/metric-card";
import { PageIntro } from "@/components/page-intro";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

export default async function AdminStoresPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const { data: stores } = await supabase
    .from("stores")
    .select("id, name, plan, subscription_status, is_active, created_at, gstin, phone, address")
    .order("created_at", { ascending: false });

  const totalStores = stores?.length ?? 0;
  const activeStores = stores?.filter((store) => store.is_active).length ?? 0;
  const proStores = stores?.filter((store) => store.plan === "pro").length ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("subtitle")}
        icon={<Building2 className="h-5 w-5" />}
        action={<AddStoreForm />}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MetricCard
          label={t("metricTotalStores")}
          value={totalStores}
          hint={t("metricTotalStoresHint")}
          icon={<Building2 className="h-4 w-4" />}
        />
        <MetricCard
          label={t("metricActiveStores")}
          value={activeStores}
          hint={t("metricActiveStoresHint")}
          icon={<Activity className="h-4 w-4" />}
          iconTone="text-success"
        />
        <MetricCard
          label={t("metricProStores")}
          value={proStores}
          hint={t("metricProStoresHint")}
          icon={<Zap className="h-4 w-4" />}
          iconTone="text-amber-500"
        />
      </div>

      <Card className="section-panel border-0">
        <CardHeader className="soft-divider flex flex-row items-center justify-between pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-primary" />
            {t("directoryTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {stores && stores.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[300px]">{t("columnName")}</TableHead>
                  <TableHead>{t("columnPlan")}</TableHead>
                  <TableHead>{t("columnStatus")}</TableHead>
                  <TableHead className="text-right">{t("columnCreated")}</TableHead>
                  <TableHead className="w-[50px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {stores.map((store) => (
                  <TableRow key={store.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/70 bg-white/80 text-primary shadow-sm">
                          <Store className="h-4 w-4" />
                        </div>
                        <span>{store.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={store.plan === "pro" ? "default" : "secondary"} className="capitalize">
                        {store.plan}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div
                          className={`h-2.5 w-2.5 rounded-full ${
                            store.is_active ? "bg-success" : "bg-destructive"
                          }`}
                        />
                        <span className="capitalize text-muted-foreground">
                          {store.subscription_status.replace(/_/g, " ")}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatDate(store.created_at)}
                    </TableCell>
                    <TableCell>
                      <StoreRowActions store={store} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/70 bg-white/75 shadow-inner">
                <Building2 className="h-10 w-10 text-primary/80" />
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">{t("noStoresYet")}</p>
              <AddStoreForm />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
