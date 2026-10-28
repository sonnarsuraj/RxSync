import { cache } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MessageCircle } from "lucide-react";
import { buildRefillList, todayKeyIST } from "@/lib/refill";
import { loadRefillLinesCached } from "@/lib/refill-loader";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { HubTabPill } from "./hub-tab-context";

// Same page cap as the mobile dashboard strip, so the two views always count the same customers.
const DASHBOARD_MAX_PAGES = 10;

const getDueRefills = cache(async (storeId: number) => {
  const { lines, failed } = await loadRefillLinesCached(storeId, DASHBOARD_MAX_PAGES);
  if (failed) return { failed: true as const, due: [] };
  const due = buildRefillList(lines, todayKeyIST()).filter((c) => c.bucket === "dueNow");
  return { failed: false as const, due };
});

/** "• 3 refills due" for the attention strip. Streams in after the page; renders nothing when none are due. */
export async function RefillsAttentionText({ storeId }: { storeId: number }) {
  const { due } = await getDueRefills(storeId);
  if (due.length === 0) return null;
  const t = await getTranslations("DashboardDesktop");
  return (
    <>
      <span aria-hidden> • </span>
      <span>{t("refillsDueText", { count: due.length })}</span>
    </>
  );
}

export async function RefillsAttentionPill({ storeId }: { storeId: number }) {
  const { due } = await getDueRefills(storeId);
  if (due.length === 0) return null;
  const t = await getTranslations("DashboardDesktop");
  return <HubTabPill tab="refills">{t("pillRefills", { count: due.length })}</HubTabPill>;
}

/** The Operations Hub "Refills" tab: customers due to buy again, each with a one-tap WhatsApp reminder. */
export async function HubRefillsPanel({ storeId, storeName }: { storeId: number; storeName: string }) {
  const { due, failed } = await getDueRefills(storeId);
  const t = await getTranslations("DashboardDesktop");
  const tr = await getTranslations("Refills");

  if (failed) return <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-destructive">{tr("loadFailed")}</div>;
  if (due.length === 0) return <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">{t("refillsEmpty")}</div>;

  const dueLabel = (days: number) => (days === 0 ? tr("dueToday") : days < 0 ? tr("dueIn", { days: -days }) : tr("lateBy", { days }));

  return (
    <div>
      <ul>
        {due.slice(0, 8).map((customer) => {
          const meds = customer.medicines.filter((m) => m.bucket === "dueNow");
          const canSend = !!customer.phone && isPlausiblePhone(customer.phone);
          return (
            <li key={customer.customerId} className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 first:border-t-0">
              <div className="min-w-0">
                <Link href={`/dashboard/customers/${customer.customerId}`} className="block truncate text-sm font-semibold hover:text-primary hover:underline">
                  {customer.name}
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {meds.map((m) => m.medicineName).join(", ")} · {dueLabel(Math.max(...meds.map((m) => m.daysOverdue)))}
                </p>
              </div>
              {canSend ? (
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href={buildWhatsAppShareUrl(
                    customer.phone as string,
                    tr("message", { name: customer.name, store: storeName, medicines: customer.medicines.map((m) => m.medicineName).join(", ") }),
                  )}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-card px-3 text-xs font-semibold transition-colors hover:bg-muted"
                >
                  <MessageCircle className="size-3.5 text-[#25D366]" strokeWidth={1.75} />
                  {t("remind")}
                </a>
              ) : (
                <span className="shrink-0 text-xs text-muted-foreground">{t("noPhone")}</span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="border-t border-border px-5 py-3">
        <Link href="/dashboard/refills" className="text-xs font-semibold text-primary hover:underline">
          {t("openRefills", { count: due.length })}
        </Link>
      </div>
    </div>
  );
}
