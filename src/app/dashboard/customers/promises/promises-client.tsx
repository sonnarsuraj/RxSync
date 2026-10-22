"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setPromiseStatus } from "@/lib/actions/customers-plus";
import { daysBetween, todayKeyIST, type PromiseBucket, type PromiseStatus } from "@/lib/promises";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn, formatCurrency } from "@/lib/utils";

export type PromiseRow = {
  id: number;
  customer_id: number;
  promised_amount: number;
  promised_on: string;
  status: PromiseStatus;
  note: string | null;
  name: string;
  phone: string | null;
  balance: number;
};

const dateLabel = (key: string) =>
  new Date(`${key.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "2-digit", month: "short" });

const ORDER: PromiseBucket[] = ["overdue", "today", "upcoming"];
const TONE: Record<PromiseBucket, string> = {
  overdue: "border-red-300 bg-red-50 dark:border-red-400/30 dark:bg-red-400/10",
  today: "border-amber-300 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/10",
  upcoming: "border-border bg-card",
};

export function PromisesClient({
  groups,
  totals,
  storeName,
}: {
  groups: Record<PromiseBucket, PromiseRow[]>;
  totals: Record<PromiseBucket, number>;
  storeName: string;
}) {
  const t = useTranslations("CustomersPlus");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const none = ORDER.every((k) => groups[k].length === 0);

  const kept = (id: number) =>
    startTransition(async () => {
      const res = await setPromiseStatus(id, "kept");
      if (!res.success) return void toast.error(t("errSave"));
      toast.success(t("promiseKeptToast"));
      router.refresh();
    });

  if (none) return <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t("promisesEmpty")}</p>;

  return (
    <div className="flex flex-col gap-5">
      {ORDER.map((bucket) =>
        groups[bucket].length === 0 ? null : (
          <section key={bucket} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {t(`bucket_${bucket}`)} <span className="font-normal text-muted-foreground">({groups[bucket].length})</span>
              </h2>
              <span className="text-sm font-semibold tabular-nums">{formatCurrency(totals[bucket])}</span>
            </div>
            <ul className="flex flex-col gap-2">
              {groups[bucket].map((p) => {
                const late = Math.max(0, daysBetween(p.promised_on, todayKeyIST()));
                const text = t("promiseReminder", { name: p.name, store: storeName, amount: formatCurrency(p.promised_amount), date: dateLabel(p.promised_on) });
                const canWa = !!p.phone && isPlausiblePhone(p.phone);
                return (
                  <li key={p.id} className={cn("flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between", TONE[bucket])}>
                    <div className="min-w-0">
                      <Link href={`/dashboard/customers/${p.customer_id}`} className="font-medium hover:text-primary hover:underline">
                        {p.name}
                      </Link>
                      <p className="text-sm tabular-nums">
                        <span className="font-semibold">{formatCurrency(p.promised_amount)}</span>{" "}
                        <span className="text-muted-foreground">
                          {t("promiseBy", { date: dateLabel(p.promised_on) })}
                          {bucket === "overdue" ? ` · ${t("daysLate", { count: late })}` : ""}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("owesNow", { amount: formatCurrency(p.balance) })}
                        {p.note ? ` · ${p.note}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canWa ? (
                        <Button
                          variant="outline"
                          className="h-10 gap-1.5 whitespace-nowrap border-[#25D366]/30 text-[#25D366] hover:bg-[#25D366]/10 hover:text-[#128C7E] sm:h-8"
                          render={<a href={buildWhatsAppShareUrl(p.phone!, text)} target="_blank" rel="noopener noreferrer" />}
                          nativeButton={false}
                        >
                          <MessageCircle className="h-4 w-4" />
                          {t("remind")}
                        </Button>
                      ) : (
                        <span className="self-center text-xs text-muted-foreground">{t("noPhone")}</span>
                      )}
                      <Button type="button" className="h-10 whitespace-nowrap sm:h-8" disabled={pending} onClick={() => kept(p.id)}>
                        {t("markKept")}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}
