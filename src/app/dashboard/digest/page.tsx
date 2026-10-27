import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { ScoreRing, healthTone } from "@/components/store-health-card";
import { TargetProgressBody } from "@/components/target-progress-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { loadDigest, loadHealth, loadTargetProgress } from "@/lib/owner-data";
import { loadMonthReview } from "@/lib/month-review-data";
import { MonthReviewCard } from "@/components/month-review-card";
import { formatDelta, formatDigestText, type Digest, type DigestLabels } from "@/lib/digest";
import type { Anomaly } from "@/lib/anomalies";
import { DigestActions } from "./digest-actions";
import { TargetForm } from "./target-form";

export const dynamic = "force-dynamic";

function Delta({ pct, label }: { pct: number | null; label: string }) {
  if (pct === null) return null;
  const up = pct > 0;
  const down = pct < 0;
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[0.6875rem] font-medium tabular-nums",
        up && "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
        down && "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
        !up && !down && "bg-muted text-muted-foreground",
      )}
      title={label}
    >
      {formatDelta(pct)}
    </span>
  );
}

export default async function DigestPage() {
  const t = await getTranslations("Digest");
  const profile = await getCurrentProfile();
  const intro = <PageIntro title={t("title")} description={t("subtitle")} />;
  if (!profile?.store_id || !["owner", "accountant", "pharmacist"].includes(profile.role)) {
    return (
      <div className="space-y-4">
        {intro}
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">{t("noAccess")}</p>
      </div>
    );
  }

  const supabase = await createClient();
  let digest: Digest;
  try {
    digest = await loadDigest(supabase, profile.store_id);
  } catch {
    return (
      <div className="space-y-4">
        {intro}
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-destructive">{t("loadFailed")}</p>
      </div>
    );
  }
  // The month card is a nice-to-have: if its reads fail the rest of the digest still shows.
  const [health, target, monthReview] = await Promise.all([
    loadHealth(supabase, profile.store_id),
    loadTargetProgress(supabase, profile.store_id),
    loadMonthReview(supabase, profile.store_id).catch(() => null),
  ]);
  const canSetTarget = profile.role === "owner" || profile.role === "accountant";

  const anomalyText = (a: Anomaly): string => {
    const number = a.saleNumber ?? "";
    switch (a.kind) {
      case "high_discount":
        return a.amount === undefined
          ? t("anomaly.highLineDiscount", { number, percent: a.value })
          : t("anomaly.highDiscount", { number, percent: a.value, amount: formatCurrency(a.amount) });
      case "cancelled":
        return t("anomaly.cancelled", { number, amount: formatCurrency(a.value) });
      case "edited":
        return t("anomaly.edited", { number, amount: formatCurrency(a.value) });
      default:
        return a.value < 0 ? t("anomaly.cashShort", { amount: formatCurrency(Math.abs(a.value)) }) : t("anomaly.cashExcess", { amount: formatCurrency(a.value) });
    }
  };
  const labels: DigestLabels = {
    title: t("title"),
    sales: t("todaySales"),
    bills: t("bills"),
    avgBill: t("avgBill"),
    cash: t("cash"),
    upi: t("upi"),
    card: t("card"),
    udhaar: t("udhaar"),
    udhaarCollected: t("udhaarCollected"),
    vsLastWeek: t("vsLastWeek"),
    topMedicines: t("topMedicines"),
    lowStock: t("lowStock"),
    expiring: t("expiring30"),
    needsReview: t("needsReview"),
    anomaly: anomalyText,
    footer: t("textFooter"),
  };
  const dateLabel = formatDate(`${digest.date}T12:00:00+05:30`);
  const text = formatDigestText(digest, profile.store?.name ?? "RxSync", labels, formatCurrency, dateLabel);
  const d = digest.today;
  const vs = t("vsLastWeek");

  return (
    <div className="space-y-4">
      {intro}
      <DigestActions text={text} />

      <section aria-label={t("todaySales")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="min-w-0">
          <MetricCard label={t("todaySales")} value={formatCurrency(d.totalSales)} className="tabular-nums" />
          <div className="mt-1 px-1">
            <Delta pct={digest.deltas.sales} label={vs} />
          </div>
        </div>
        <div className="min-w-0">
          <MetricCard label={t("bills")} value={d.billCount} className="tabular-nums" />
          <div className="mt-1 px-1">
            <Delta pct={digest.deltas.bills} label={vs} />
          </div>
        </div>
        <div className="min-w-0">
          <MetricCard label={t("avgBill")} value={formatCurrency(d.averageBill)} className="tabular-nums" />
          <div className="mt-1 px-1">
            <Delta pct={digest.deltas.averageBill} label={vs} />
          </div>
        </div>
        <MetricCard label={t("udhaarCollected")} value={formatCurrency(digest.udhaarCollected)} className="tabular-nums" />
      </section>
      {digest.deltas.sales === null ? <p className="-mt-2 text-xs text-muted-foreground">{t("noLastWeek")}</p> : <p className="-mt-2 text-xs text-muted-foreground">{vs}</p>}

      {monthReview ? <MonthReviewCard review={monthReview} /> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("collections")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              {(
                [
                  ["cash", d.cash],
                  ["upi", d.upi],
                  ["card", d.card],
                  ["udhaar", d.onCredit],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{t(k)}</dt>
                  <dd className="font-semibold tabular-nums">{formatCurrency(v)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("topMedicines")}</CardTitle>
          </CardHeader>
          <CardContent>
            {digest.topMedicines.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noSalesYet")}</p>
            ) : (
              <ol className="space-y-1.5 text-sm">
                {digest.topMedicines.map((m, i) => (
                  <li key={m.name} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate">
                      <span className="mr-2 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                      {m.name}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {m.quantity} <span className="text-xs font-normal text-muted-foreground">{t("qty")}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Link href="/dashboard/orders" className="min-h-11 rounded-lg border border-border bg-card p-3 hover:border-primary/40">
          <p className="text-xs text-muted-foreground">{t("lowStock")}</p>
          <p className="text-xl font-bold tabular-nums">{digest.lowStockCount}</p>
          <p className="text-xs text-muted-foreground">{t("lowStockHint")}</p>
        </Link>
        <Link href="/dashboard/insights/expiry-markdown" className="min-h-11 rounded-lg border border-border bg-card p-3 hover:border-primary/40">
          <p className="text-xs text-muted-foreground">{t("expiring30")}</p>
          <p className="text-xl font-bold tabular-nums">{digest.expiring30Count}</p>
          <p className="text-xs text-muted-foreground">{t("expiring30Hint")}</p>
        </Link>
      </div>

      <section className="rounded-lg border border-border bg-card p-4" aria-label={t("needsReview")}>
        <h2 className="text-base font-semibold">{t("needsReview")}</h2>
        {digest.anomalies.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("allClear")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {digest.anomalies.map((a, i) => {
              const row = (
                <span className="flex min-h-10 items-center gap-2 py-2 text-sm">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
                  {anomalyText(a)}
                </span>
              );
              return (
                <li key={`${a.kind}-${a.saleId ?? i}`}>
                  {a.saleId ? (
                    <Link href={`/dashboard/sales/${a.saleId}/invoice`} className="block hover:underline">
                      {row}
                    </Link>
                  ) : (
                    row
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="target" className="scroll-mt-20 rounded-lg border border-border bg-card p-4" aria-label={t("target.title")}>
        <h2 className="mb-3 text-base font-semibold">{t("target.title")}</h2>
        {target ? <TargetProgressBody data={target} /> : <p className="text-sm text-muted-foreground">{t("target.noTarget")}</p>}
        <div className="mt-4">
          {canSetTarget ? <TargetForm initial={target?.target ?? null} hasTarget={!!target} /> : <p className="text-xs text-muted-foreground">{t("target.readOnly")}</p>}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-4" aria-label={t("health.breakdown")}>
        <div className="flex items-center gap-4">
          <ScoreRing score={health.score} size={88} label={`${health.score} ${t("health.outOf")}`} />
          <div>
            <h2 className="text-base font-semibold">{t("health.breakdown")}</h2>
            <p className="text-sm font-medium">{t("health.grade", { grade: health.grade })}</p>
            <p className="text-xs text-muted-foreground">{t("health.breakdownHint")}</p>
          </div>
        </div>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {health.parts.map((p) => (
            <li key={p.key} className="min-w-0 rounded-md border border-border p-3">
              <p className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-medium">{t(`health.parts.${p.key}`)}</span>
                <span className={cn("shrink-0 font-bold tabular-nums", healthTone(p.score).text)}>{p.score}</span>
              </p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className={cn("h-full rounded-full", p.score >= 70 ? "bg-emerald-600" : p.score >= 55 ? "bg-amber-500" : "bg-red-600")} style={{ width: `${p.score}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">{t(`health.hints.${p.hintKey}`, p.hintParams)}</p>
              <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">{t("health.weight", { weight: p.weight })}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
