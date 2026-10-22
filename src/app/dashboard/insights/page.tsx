import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Banknote,
  Boxes,
  CalendarClock,
  HeartPulse,
  IndianRupee,
  LineChart,
  Package,
  PackageX,
  Percent,
  PieChart,
  Receipt,
  Scale,
  Stethoscope,
  Tags,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { INSIGHTS_REGISTRY, type InsightEntry, type InsightGroup } from "./registry.generated";

// Whitelist for meta.json "icon" values. Add an icon here before using it in a meta.json (unknown names fall back to BarChart3).
const ICONS: Record<string, LucideIcon> = {
  ArrowRight,
  BarChart3,
  Banknote,
  Boxes,
  CalendarClock,
  HeartPulse,
  IndianRupee,
  LineChart,
  Package,
  PackageX,
  Percent,
  PieChart,
  Receipt,
  Scale,
  Stethoscope,
  Tags,
  TrendingUp,
  Users,
  Wallet,
};

const GROUP_ORDER: InsightGroup[] = ["stock", "money", "people"];
const GROUP_KEY: Record<InsightGroup, string> = { stock: "groupStock", money: "groupMoney", people: "groupPeople" };

const camel = (slug: string) => slug.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

export default async function InsightsHubPage() {
  const t = await getTranslations("Insights");
  const has = (key: string) => t.has(key as never);
  const title = (e: InsightEntry) => (has(`${camel(e.slug)}Title`) ? t(`${camel(e.slug)}Title` as never) : e.slug);
  const desc = (e: InsightEntry) => (has(`${camel(e.slug)}Desc`) ? t(`${camel(e.slug)}Desc` as never) : "");

  const groups = GROUP_ORDER.map((g) => ({ group: g, entries: INSIGHTS_REGISTRY.filter((e) => e.group === g) })).filter((g) => g.entries.length > 0);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <PageIntro title={t("hubTitle")} description={t("hubDesc")} />
      {groups.map(({ group, entries }) => (
        <section key={group} aria-labelledby={`insights-${group}`} className="flex flex-col gap-3">
          <h2 id={`insights-${group}`} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t(GROUP_KEY[group] as never)}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {entries.map((e) => {
              const Icon = ICONS[e.icon] ?? BarChart3;
              return (
                <Link
                  key={e.slug}
                  href={`/dashboard/insights/${e.slug}`}
                  className="group flex min-h-[4.5rem] items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{title(e)}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{desc(e)}</span>
                  </span>
                  <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
