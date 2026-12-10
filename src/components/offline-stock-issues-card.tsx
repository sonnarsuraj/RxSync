"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, Check } from "lucide-react";
import { toast } from "sonner";
import { resolveSaleStockIssue } from "@/lib/actions/desktop-stock-issues";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type OfflineStockIssueItem = {
  id: number;
  saleId: number;
  saleNumber: string;
  medicineName: string;
  batchNo: string;
  shortQty: number;
};

export function OfflineStockIssuesCard({ items }: { items: OfflineStockIssueItem[] }) {
  const t = useTranslations("Desktop");
  const [resolvedIds, setResolvedIds] = useState<number[]>([]);
  const [isPending, startTransition] = useTransition();

  const visible = items.filter((item) => !resolvedIds.includes(item.id));
  if (visible.length === 0) return null;

  function handleResolve(id: number) {
    startTransition(async () => {
      const res = await resolveSaleStockIssue(id);
      if (res.error) {
        toast.error(t("stockIssueResolveError"));
        return;
      }
      setResolvedIds((prev) => [...prev, id]);
      toast.success(t("stockIssueResolved"));
    });
  }

  return (
    <Card className="border-amber-300/70 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
          <CardTitle className="text-sm font-bold text-amber-950 dark:text-amber-100">
            {t("stockIssuesTitle")}
          </CardTitle>
        </div>
        <CardDescription className="text-xs text-amber-900/80 dark:text-amber-200/80">
          {t("stockIssuesSubtitle")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {visible.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-card px-3 py-2 text-xs dark:border-amber-900/50"
          >
            <div className="min-w-0">
              <Link
                href={`/dashboard/sales/${item.saleId}/invoice`}
                className="font-semibold text-foreground underline underline-offset-2"
              >
                {item.saleNumber}
              </Link>{" "}
              · <span className="font-medium">{item.medicineName}</span> ({item.batchNo}) ·{" "}
              <span className="font-semibold text-amber-800 dark:text-amber-300">
                {t("stockIssueShortQty", { qty: item.shortQty })}
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={() => handleResolve(item.id)}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Check className="h-3.5 w-3.5" />
              {t("stockIssueMarkFixed")}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
