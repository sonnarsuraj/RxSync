import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { AddStoreForm } from "./add-store-form";
import { StoreRowActions } from "./store-row-actions";
import { Building2, Activity, Store, Zap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function AdminStoresPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const { data: stores } = await supabase
    .from("stores")
    .select("id, name, plan, subscription_status, is_active, created_at, gstin, phone, address")
    .order("created_at", { ascending: false });

  const totalStores = stores?.length || 0;
  const activeStores = stores?.filter((s) => s.is_active).length || 0;
  const proStores = stores?.filter((s) => s.plan === "pro").length || 0;

  return (
    <div className="flex flex-col gap-8 max-w-7xl mx-auto w-full">
      {/* Header Section with Gradient */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/10 via-primary/5 to-background p-8 border border-primary/10 shadow-sm">
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-foreground to-foreground/70 bg-clip-text text-transparent">
              {t("title")}
            </h1>
            <p className="mt-2 text-muted-foreground text-lg max-w-xl">
              {t("subtitle")}
            </p>
          </div>
          <div className="flex-shrink-0">
            <AddStoreForm />
          </div>
        </div>
        {/* Decorative elements */}
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-1/3">
          <div className="h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="bg-gradient-to-br from-card to-card/50 shadow-sm border-primary/5 transition-all hover:shadow-md hover:border-primary/20">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Stores
            </CardTitle>
            <Building2 className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">{totalStores}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Registered pharmacies
            </p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-card to-card/50 shadow-sm border-primary/5 transition-all hover:shadow-md hover:border-primary/20">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Operations
            </CardTitle>
            <Activity className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">{activeStores}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Currently active on platform
            </p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-card to-card/50 shadow-sm border-primary/5 transition-all hover:shadow-md hover:border-primary/20">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Pro Subscriptions
            </CardTitle>
            <Zap className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-foreground">{proStores}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Stores on Premium tier
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Stores Data Table */}
      <div className="rounded-2xl border border-primary/5 bg-card text-card-foreground shadow-sm overflow-hidden">
        <div className="flex items-center px-6 py-5 border-b bg-muted/30">
          <Store className="h-5 w-5 mr-3 text-primary" />
          <h2 className="font-semibold text-lg">Stores Directory</h2>
        </div>
        <div className="p-0">
          {stores && stores.length > 0 ? (
            <Table>
              <TableHeader className="bg-muted/10">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[300px] h-12">{t("columnName")}</TableHead>
                  <TableHead className="h-12">{t("columnPlan")}</TableHead>
                  <TableHead className="h-12">{t("columnStatus")}</TableHead>
                  <TableHead className="text-right h-12">{t("columnCreated")}</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stores.map((store) => (
                  <TableRow key={store.id} className="transition-colors hover:bg-muted/40 group">
                    <TableCell className="font-medium py-4">
                      <div className="flex items-center space-x-4">
                        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center border border-primary/10 transition-colors group-hover:bg-primary group-hover:text-primary-foreground text-primary">
                          <Store className="h-5 w-5" />
                        </div>
                        <span className="text-base">{store.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={store.plan === "pro" ? "default" : "secondary"} className="capitalize px-3 py-1 text-xs">
                        {store.plan}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center space-x-2">
                        <div className={`h-2.5 w-2.5 rounded-full ${store.is_active ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]' : 'bg-destructive'}`} />
                        <span className="text-sm font-medium text-muted-foreground capitalize">{store.subscription_status}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {new Date(store.created_at).toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric'
                      })}
                    </TableCell>
                    <TableCell>
                      <StoreRowActions store={store} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-muted/10">
              <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center mb-6 border border-primary/10 shadow-inner">
                <Building2 className="h-10 w-10 text-primary/80" />
              </div>
              <h3 className="text-xl font-bold tracking-tight mb-2">No stores yet</h3>
              <p className="text-sm text-muted-foreground max-w-sm mb-8 leading-relaxed">
                {t("noStoresYet")}
              </p>
              <AddStoreForm />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
