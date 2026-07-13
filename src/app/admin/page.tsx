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

export default async function AdminStoresPage() {
  const t = await getTranslations("Admin");
  const supabase = await createClient();
  const { data: stores } = await supabase
    .from("stores")
    .select("id, name, plan, subscription_status, is_active, created_at")
    .order("created_at", { ascending: false });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <AddStoreForm />
      </div>

      {stores && stores.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columnName")}</TableHead>
              <TableHead>{t("columnPlan")}</TableHead>
              <TableHead>{t("columnStatus")}</TableHead>
              <TableHead>{t("columnCreated")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {stores.map((store) => (
              <TableRow key={store.id}>
                <TableCell className="font-medium">{store.name}</TableCell>
                <TableCell className="capitalize">{store.plan}</TableCell>
                <TableCell>
                  <Badge variant={store.is_active ? "default" : "secondary"}>
                    {store.subscription_status}
                  </Badge>
                </TableCell>
                <TableCell>
                  {new Date(store.created_at).toLocaleDateString()}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noStoresYet")}</p>
      )}
    </div>
  );
}
