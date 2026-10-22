"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Check, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

export type Visitor = { id: number; name: string; phone: string; lastVisit: string; bills: number };

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" });

/** One WhatsApp tap per customer; "sent" is remembered per customer per day in this browser only. */
export function FeedbackClient({ visitors, todayKey, storeName }: { visitors: Visitor[]; todayKey: string; storeName: string }) {
  const t = useTranslations("CustomersPlus");
  const key = `rxsync:feedback:${todayKey}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => "[]",
  );
  const sent = useMemo(() => {
    try {
      return new Set<number>(JSON.parse(raw) as number[]);
    } catch {
      return new Set<number>();
    }
  }, [raw]);

  const markSent = useCallback(
    (id: number) => {
      try {
        const next = new Set(sent).add(id);
        localStorage.setItem(key, JSON.stringify([...next]));
      } catch {
        // remembering is a convenience only
      }
      listeners.forEach((l) => l());
    },
    [sent, key],
  );

  const usable = visitors.filter((v) => isPlausiblePhone(v.phone));
  if (usable.length === 0) return <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t("feedbackEmpty")}</p>;

  const pendingCount = usable.filter((v) => !sent.has(v.id)).length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("feedbackSummary", { total: usable.length, pending: pendingCount })}</p>
      <ul className="flex flex-col gap-2">
        {[...usable].sort((a, b) => Number(sent.has(a.id)) - Number(sent.has(b.id)) || b.lastVisit.localeCompare(a.lastVisit)).map((v) => {
          const done = sent.has(v.id);
          const text = t("feedbackMessage", { name: v.name, store: storeName });
          return (
            <li key={v.id} className={cn("flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3", done && "opacity-60")}>
              <div className="min-w-0">
                <p className="truncate font-medium">{v.name}</p>
                <p className="text-xs text-muted-foreground">
                  {t("lastVisit", { date: dateLabel(v.lastVisit) })} · {t("billsCount", { count: v.bills })}
                </p>
              </div>
              <Button
                variant={done ? "ghost" : "outline"}
                className="h-10 shrink-0 gap-1.5 whitespace-nowrap border-[#25D366]/30 text-[#25D366] hover:bg-[#25D366]/10 hover:text-[#128C7E] sm:h-8"
                render={<a href={buildWhatsAppShareUrl(v.phone, text)} target="_blank" rel="noopener noreferrer" onClick={() => markSent(v.id)} />}
                nativeButton={false}
              >
                {done ? <Check className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}
                {done ? t("sentAgain") : t("askFeedback")}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
