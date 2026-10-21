"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { buildWhatsAppShareUrl, isPlausiblePhone } from "@/lib/whatsapp";
import { formatCurrency } from "@/lib/utils";

type Debtor = { id: number; name: string; phone: string | null; credit_balance: number };

const sentKey = () => `rxsync:reminders:${new Date().toLocaleDateString("en-CA")}`;

/** customer id -> the balance they were reminded about today, so a second run the same day does not nag them again. */
function readSent(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(sentKey()) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function writeSent(map: Record<string, number>) {
  try {
    localStorage.setItem(sentKey(), JSON.stringify(map));
  } catch {
    // remembering is a convenience only
  }
}

const defaultMessage = (c: Debtor) =>
  `Hello ${c.name},\nThis is a friendly reminder that your outstanding credit balance is ${formatCurrency(c.credit_balance)}. Please arrange for payment at your earliest convenience. Thank you!`;

/**
 * Sends the same udhaar reminder to many customers, one tap each. WhatsApp cannot be bulk-sent from a web page, so
 * this steps through the list: it opens WhatsApp with the message ready for the current customer, then moves to the
 * next. Customers without a usable phone number are skipped, and people already reminded today (about the same
 * balance) are left out unless asked for.
 */
export function ReminderQueue({ customers }: { customers: Debtor[] }) {
  const t = useTranslations("Reminders");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [again, setAgain] = useState(false);
  // `sent` is what has been reminded (written back as we go); `startSent` is the same map frozen when the dialog
  // opened, so the queue does not shrink under the current position as people are marked done.
  const [sent, setSent] = useState<Record<string, number>>({});
  const [startSent, setStartSent] = useState<Record<string, number>>({});
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [sentCount, setSentCount] = useState(0);

  const withPhone = useMemo(() => customers.filter((c) => c.phone && isPlausiblePhone(c.phone)), [customers]);
  const noPhone = customers.length - withPhone.length;
  const queue = useMemo(
    () => (again ? withPhone : withPhone.filter((c) => startSent[String(c.id)] !== c.credit_balance)),
    [withPhone, startSent, again],
  );
  const current = queue[index];
  const message = current ? (overrides[current.id] ?? defaultMessage(current)) : "";

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      const stored = readSent();
      setSent(stored);
      setStartSent(stored);
      setIndex(0);
      setSentCount(0);
      setAgain(false);
      setOverrides({});
    }
  }

  function markSentAndNext() {
    if (!current) return;
    const next = { ...sent, [String(current.id)]: current.credit_balance };
    setSent(next);
    writeSent(next);
    setSentCount((n) => n + 1);
    setIndex((i) => i + 1);
  }

  const alreadyToday = withPhone.length - withPhone.filter((c) => startSent[String(c.id)] !== c.credit_balance).length;
  const finished = open && queue.length > 0 && index >= queue.length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" disabled={customers.length === 0}>
            <MessageCircle className="h-4 w-4 text-[#25D366]" />
            {t("button")}
          </Button>
        }
      />
      <DialogContent className="w-[95vw] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        {finished ? (
          <div className="flex flex-col gap-2 py-4 text-sm">
            <p className="font-medium">{t("finished", { count: sentCount })}</p>
            {noPhone > 0 ? <p className="text-muted-foreground">{t("noPhone", { count: noPhone })}</p> : null}
            {alreadyToday > 0 && !again ? (
              <Button type="button" variant="outline" size="sm" className="mt-1 w-fit" onClick={() => { setAgain(true); setIndex(0); }}>
                {t("remindAgain", { count: alreadyToday })}
              </Button>
            ) : null}
          </div>
        ) : current ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{t("progress", { current: index + 1, total: queue.length })}</span>
              {noPhone > 0 ? <span>{t("noPhone", { count: noPhone })}</span> : null}
            </div>
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <p className="text-sm font-semibold">{current.name}</p>
              <p className="text-xs text-muted-foreground">
                {current.phone} · {formatCurrency(current.credit_balance)}
              </p>
            </div>
            <Textarea
              value={message}
              rows={5}
              onChange={(e) => setOverrides((o) => ({ ...o, [current.id]: e.target.value }))}
              aria-label={t("messageLabel")}
              className="text-sm"
            />
            <DialogFooter className="gap-2 sm:justify-between">
              <Button type="button" variant="ghost" onClick={() => setIndex((i) => i + 1)}>
                {t("skip")}
              </Button>
              <Button
                render={<a href={buildWhatsAppShareUrl(current.phone as string, message)} target="_blank" rel="noopener noreferrer" />}
                nativeButton={false}
                onClick={markSentAndNext}
                className="bg-[#25D366] text-white hover:bg-[#128C7E]"
              >
                <ExternalLink className="h-4 w-4" />
                {t("openWhatsApp")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="flex flex-col gap-2 py-4 text-sm">
            <p className="text-muted-foreground">{t("nobody")}</p>
            {alreadyToday > 0 && !again ? (
              <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => { setAgain(true); setIndex(0); }}>
                {t("remindAgain", { count: alreadyToday })}
              </Button>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
