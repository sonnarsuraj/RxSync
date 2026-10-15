"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BellRing, CheckCircle2, MessageCircle, Search, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dayKey, todayKeyIST, type RefillBucket, type RefillCustomer } from "@/lib/refill";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

type Filter = RefillBucket | "all";

const BUCKET_VARIANT: Record<RefillBucket, "warning" | "secondary" | "outline"> = {
  dueNow: "warning",
  upcoming: "secondary",
  lapsed: "outline",
};

// "Reminded" is a per-device convenience (so the same person isn't pinged twice in a week), not shared state.
const REMINDED_DAYS = 7;

function readReminded(key: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeReminded(key: string, value: Record<string, string>) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private window / blocked storage: the chip just won't persist */
  }
}

function daysBetween(fromKey: string, toKey: string) {
  return Math.round((Date.parse(toKey) - Date.parse(fromKey)) / 86_400_000);
}

export function RefillsClient({
  customers,
  loadFailed,
  storeId,
  storeName,
}: {
  customers: RefillCustomer[];
  loadFailed: boolean;
  storeId: number;
  storeName: string;
}) {
  const t = useTranslations("Refills");
  const locale = useLocale();
  const storageKey = `rxsync:refills:reminded:${storeId}`;
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [reminded, setReminded] = useState<Record<string, string>>({});
  const today = todayKeyIST();

  useEffect(() => {
    // Read after mount: localStorage doesn't exist while the server renders.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReminded(readReminded(storageKey));
  }, [storageKey]);

  const counts = useMemo(() => {
    const c = { dueNow: 0, upcoming: 0, lapsed: 0, all: customers.length };
    for (const customer of customers) c[customer.bucket]++;
    return c;
  }, [customers]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter !== "all" && c.bucket !== filter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.medicines.some((m) => m.medicineName.toLowerCase().includes(q));
    });
  }, [customers, filter, query]);

  const dateFmt = useMemo(() => new Intl.DateTimeFormat(locale === "en" ? "en-IN" : locale, { day: "numeric", month: "short" }), [locale]);
  const fmt = (key: string) => dateFmt.format(new Date(`${key}T00:00:00`));

  function remindedRecently(customerId: number) {
    const when = reminded[String(customerId)];
    return when !== undefined && daysBetween(when, today) < REMINDED_DAYS;
  }

  function send(customer: RefillCustomer) {
    if (!customer.phone || !isPlausiblePhone(customer.phone)) return;
    const message = t("message", {
      name: customer.name,
      store: storeName,
      medicines: customer.medicines.map((m) => m.medicineName).join(", "),
    });
    window.open(buildWhatsAppShareUrl(customer.phone, message), "_blank", "noopener,noreferrer");
    const next = { ...reminded, [String(customer.customerId)]: dayKey(new Date()) };
    setReminded(next);
    writeReminded(storageKey, next);
  }

  function dueLabel(days: number) {
    if (days === 0) return t("dueToday");
    if (days < 0) return t("dueIn", { days: -days });
    return t("lateBy", { days });
  }

  if (customers.length === 0 && loadFailed) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-10 text-center text-sm font-medium text-destructive">
        {t("loadFailed")}
      </div>
    );
  }

  if (customers.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-4 py-14 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-muted">
          <BellRing className="size-7 text-muted-foreground" />
        </span>
        <p className="text-base font-semibold">{t("emptyTitle")}</p>
        <p className="max-w-md text-sm text-muted-foreground">{t("emptyBody")}</p>
      </div>
    );
  }

  const chips: Array<[Filter, string]> = [
    ["all", t("filterAll", { count: counts.all })],
    ["dueNow", t("filterDueNow", { count: counts.dueNow })],
    ["upcoming", t("filterUpcoming", { count: counts.upcoming })],
    ["lapsed", t("filterLapsed", { count: counts.lapsed })],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {chips.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                "h-9 shrink-0 rounded-lg border px-3 text-xs font-semibold",
                filter === value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            className="h-10 pl-9"
            inputMode="search"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">{t("noMatches")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((customer) => {
            const hasPhone = !!customer.phone && isPlausiblePhone(customer.phone);
            const done = remindedRecently(customer.customerId);
            return (
              <li key={customer.customerId} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold">{customer.name}</p>
                    <p className="text-xs text-muted-foreground">{hasPhone ? customer.phone : t("noPhone")}</p>
                  </div>
                  <Badge variant={BUCKET_VARIANT[customer.bucket]} className="shrink-0">
                    {t(`bucket_${customer.bucket}`)}
                  </Badge>
                </div>

                <ul className="flex flex-col gap-2">
                  {customer.medicines.map((m) => (
                    <li key={m.medicineId} className="rounded-lg bg-muted/40 px-3 py-2">
                      <p className="break-words text-sm font-medium">{m.medicineName}</p>
                      <p className="text-xs text-muted-foreground">
                        {t("lastBought", { date: fmt(m.lastBought) })} · {t("cycle", { days: m.cycleDays })}
                      </p>
                      <p
                        className={cn(
                          "text-xs font-semibold",
                          m.bucket === "dueNow" ? "text-warning" : "text-muted-foreground",
                        )}
                      >
                        {dueLabel(m.daysOverdue)}
                      </p>
                    </li>
                  ))}
                </ul>

                {hasPhone ? (
                  <div className="mt-auto flex flex-col gap-1.5">
                    <Button
                      type="button"
                      onClick={() => send(customer)}
                      className="h-11 w-full gap-2 bg-[#25D366] text-white hover:bg-[#128C7E]"
                    >
                      <MessageCircle className="size-4" />
                      {done ? t("remindAgain") : t("remind")}
                    </Button>
                    {done ? (
                      <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
                        <CheckCircle2 className="size-3.5 text-success" />
                        {t("reminded", { date: fmt(reminded[String(customer.customerId)]) })}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    className="mt-auto h-11 w-full gap-2"
                    render={<Link href={`/dashboard/customers/${customer.customerId}`} />}
                    nativeButton={false}
                  >
                    <UserPlus className="size-4" />
                    {t("addPhone")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
