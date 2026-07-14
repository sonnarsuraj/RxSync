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
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

export default async function ReportsPage() {
  const t = await getTranslations("Reports");
  const supabase = await createClient();

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const [{ data: lowStock }, { data: expiring }, { data: recentSales }] =
    await Promise.all([
      supabase
        .from("v_low_stock")
        .select("medicine_id, name, unit_label, reorder_level, total_quantity_on_hand")
        .order("total_quantity_on_hand"),
      supabase
        .from("v_expiring_batches")
        .select("batch_id, medicine_name, batch_no, expiry_date, quantity_on_hand, days_to_expiry")
        .lte("days_to_expiry", 90)
        .order("days_to_expiry"),
      supabase
        .from("sales")
        .select("sale_date, total")
        .eq("status", "completed")
        .gte("sale_date", sevenDaysAgo.toISOString()),
    ]);

  const salesByDay = new Map<string, number>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(sevenDaysAgo);
    d.setDate(d.getDate() + i);
    salesByDay.set(d.toDateString(), 0);
  }
  for (const sale of recentSales ?? []) {
    const key = new Date(sale.sale_date).toDateString();
    salesByDay.set(key, (salesByDay.get(key) ?? 0) + Number(sale.total));
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <div className="relative overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/10 via-primary/5 to-background p-8 shadow-sm">
        <div className="relative z-10">
          <h1 className="bg-gradient-to-br from-foreground to-foreground/70 bg-clip-text text-3xl font-bold tracking-tight text-transparent">
            {t("title")}
          </h1>
          <p className="mt-2 max-w-xl text-lg text-muted-foreground">{t("subtitle")}</p>
        </div>
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-1/3">
          <div className="h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        </div>
      </div>

      <Tabs defaultValue="sales">
        <TabsList>
          <TabsTrigger value="sales">{t("dailySales")}</TabsTrigger>
          <TabsTrigger value="lowStock">{t("lowStock")}</TabsTrigger>
          <TabsTrigger value="expiring">{t("expiring")}</TabsTrigger>
        </TabsList>

        <TabsContent value="sales">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("dailySalesLast7Days")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("date")}</TableHead>
                    <TableHead>{t("total")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Array.from(salesByDay.entries()).map(([day, total]) => (
                    <TableRow key={day}>
                      <TableCell>{new Date(day).toLocaleDateString()}</TableCell>
                      <TableCell>₹{total.toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lowStock">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("lowStockTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              {lowStock && lowStock.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("medicine")}</TableHead>
                      <TableHead>{t("stock")}</TableHead>
                      <TableHead>{t("reorderLevel")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStock.map((row) => (
                      <TableRow key={row.medicine_id}>
                        <TableCell>{row.name}</TableCell>
                        <TableCell>
                          {row.total_quantity_on_hand} {row.unit_label}
                        </TableCell>
                        <TableCell>{row.reorder_level}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">{t("noLowStock")}</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expiring">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("expiringTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              {expiring && expiring.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("medicine")}</TableHead>
                      <TableHead>{t("batchNo")}</TableHead>
                      <TableHead>{t("expiryDate")}</TableHead>
                      <TableHead>{t("quantity")}</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {expiring.map((row) => (
                      <TableRow key={row.batch_id}>
                        <TableCell>{row.medicine_name}</TableCell>
                        <TableCell>{row.batch_no}</TableCell>
                        <TableCell>
                          {new Date(row.expiry_date).toLocaleDateString()}
                        </TableCell>
                        <TableCell>{row.quantity_on_hand}</TableCell>
                        <TableCell>
                          {row.days_to_expiry < 0 ? (
                            <Badge variant="destructive">{t("expired")}</Badge>
                          ) : row.days_to_expiry <= 30 ? (
                            <Badge variant="destructive">{t("within30Days")}</Badge>
                          ) : row.days_to_expiry <= 60 ? (
                            <Badge variant="secondary">{t("within60Days")}</Badge>
                          ) : (
                            <Badge variant="secondary">{t("within90Days")}</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">{t("noExpiring")}</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
