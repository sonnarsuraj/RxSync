import { getTranslations } from "next-intl/server";
import { BarChart3 } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

export default async function ReportsPage() {
  const t = await getTranslations("Reports");
  const supabase = await createClient();

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const [{ data: lowStock }, { data: expiring }, { data: recentSales }] = await Promise.all([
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
  for (let index = 0; index < 7; index += 1) {
    const date = new Date(sevenDaysAgo);
    date.setDate(date.getDate() + index);
    salesByDay.set(date.toDateString(), 0);
  }
  for (const sale of recentSales ?? []) {
    const key = new Date(sale.sale_date).toDateString();
    salesByDay.set(key, (salesByDay.get(key) ?? 0) + Number(sale.total));
  }

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("subtitle")}
        icon={<BarChart3 className="h-5 w-5" />}
      />

      <Tabs defaultValue="sales">
        <TabsList className="shell-panel w-full justify-start overflow-x-auto p-2" variant="line">
          <TabsTrigger value="sales">{t("dailySales")}</TabsTrigger>
          <TabsTrigger value="lowStock">{t("lowStock")}</TabsTrigger>
          <TabsTrigger value="expiring">{t("expiring")}</TabsTrigger>
        </TabsList>

        <TabsContent value="sales">
          <Card className="section-panel border-0">
            <CardHeader>
              <CardTitle className="text-base">{t("dailySalesLast7Days")}</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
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
                      <TableCell>{formatDate(day)}</TableCell>
                      <TableCell>{formatCurrency(total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lowStock">
          <Card className="section-panel border-0">
            <CardHeader>
              <CardTitle className="text-base">{t("lowStockTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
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
                <div className="px-6 pb-6 text-sm text-muted-foreground">{t("noLowStock")}</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expiring">
          <Card className="section-panel border-0">
            <CardHeader>
              <CardTitle className="text-base">{t("expiringTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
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
                        <TableCell>{formatDate(row.expiry_date)}</TableCell>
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
                <div className="px-6 pb-6 text-sm text-muted-foreground">{t("noExpiring")}</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
