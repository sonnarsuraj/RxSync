import { getTranslations } from "next-intl/server";
import { Download, DatabaseBackup } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Owner-only: a plain link to the export route (src/app/dashboard/settings/export/route.ts). */
export async function DataExportCard() {
  const t = await getTranslations("DataExport");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <DatabaseBackup className="h-4 w-4 text-primary" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {/* A real file download, not a client fetch: the browser saves the .xlsx itself. */}
        <Button variant="outline" className="w-fit gap-2" render={<a href="/dashboard/settings/export" download />} nativeButton={false}>
          <Download className="h-4 w-4" />
          {t("button")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("note")}</p>
      </CardContent>
    </Card>
  );
}
