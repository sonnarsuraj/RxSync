"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Clock, Lock, Mail, Plus, Send, Sparkles, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { sendMeSampleSummary, updateMyEmailSettings } from "@/lib/actions/email-reports";
import { timeLabel } from "@/lib/daily-summary/time";

type Lang = "en" | "hi" | "mr";
const LANGS: { code: Lang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "mr", label: "मराठी" },
];
const MAX_EXTRA = 3;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type EmailReportSettings = {
  enabled: boolean;
  extraRecipients: string[];
  language: Lang;
  sendTime: string; // HH:MM, set by RxSync
  adminPaused: boolean;
  lastSentAt: string | null;
};

export function EmailReportsForm({ ownerEmail, initial }: { ownerEmail: string; initial: EmailReportSettings }) {
  const t = useTranslations("EmailReports");
  const appLocale = useLocale() as Lang;
  const router = useRouter();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [extra, setExtra] = useState<string[]>(initial.extraRecipients);
  const [language, setLanguage] = useState<Lang>(initial.language);
  const [draft, setDraft] = useState("");
  const [saving, startSave] = useTransition();
  const [sending, startSend] = useTransition();

  const dirty =
    enabled !== initial.enabled ||
    language !== initial.language ||
    [...extra].sort().join(",") !== [...initial.extraRecipients].sort().join(",");

  function addEmail() {
    const email = draft.trim().toLowerCase();
    if (!email) return;
    if (!EMAIL_RE.test(email)) {
      toast.error(t("invalidEmail"));
      return;
    }
    if (email === ownerEmail.toLowerCase() || extra.includes(email)) {
      toast.error(t("duplicateEmail"));
      return;
    }
    setExtra([...extra, email]);
    setDraft("");
  }

  function save() {
    startSave(async () => {
      const r = await updateMyEmailSettings({ enabled, extraRecipients: extra, language });
      if (r.error) {
        toast.error(t(r.error === "invalidEmail" ? "invalidEmail" : "saveFailed"));
        return;
      }
      toast.success(t("saved"));
      router.refresh();
    });
  }

  function sendSample() {
    startSend(async () => {
      const r = await sendMeSampleSummary();
      if (r.error) {
        toast.error(t(r.error === "sampleLimit" ? "sampleLimit" : "sampleFailed"));
        return;
      }
      toast.success(t("sampleSent", { email: (r.recipients ?? [ownerEmail]).join(", ") }), { duration: 8000 });
    });
  }

  const sameDay = initial.sendTime >= "12:00";
  const suggestLocale = appLocale !== language && appLocale !== "en" ? LANGS.find((l) => l.code === appLocale) : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-primary" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {/* On/off */}
        <label className="flex items-start justify-between gap-4 rounded-xl border border-border bg-muted/40 p-4">
          <span>
            <span className="block text-sm font-semibold">{t("toggleLabel")}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{t("toggleHint")}</span>
          </span>
          <Switch checked={enabled} onCheckedChange={setEnabled} />
        </label>

        {initial.adminPaused ? (
          <p className="rounded-lg bg-amber-100 dark:bg-amber-400/15 px-3 py-2 text-xs text-warning">{t("adminPaused")}</p>
        ) : null}

        <div className={cn("flex flex-col gap-6 transition-opacity", !enabled && "pointer-events-none opacity-50")}>
          {/* When */}
          <div className="flex items-start gap-3 rounded-xl border border-dashed border-border p-4">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="text-sm">
              <p className="font-semibold">{t(sameDay ? "scheduleSameDay" : "schedulePrevDay", { time: timeLabel(initial.sendTime) })}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("scheduleHint")}</p>
              {initial.lastSentAt ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("lastSent", { date: new Date(initial.lastSentAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) })}
                </p>
              ) : null}
            </div>
          </div>

          {/* Recipients */}
          <div className="flex flex-col gap-2">
            <Label>{t("recipients")}</Label>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs">
                <Lock className="h-3 w-3 text-muted-foreground" />
                {ownerEmail}
                <span className="text-muted-foreground">· {t("you")}</span>
              </span>
              {extra.map((email) => (
                <span key={email} className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs">
                  {email}
                  <button
                    type="button"
                    aria-label={t("remove")}
                    className="rounded-full p-0.5 hover:bg-primary/20"
                    onClick={() => setExtra(extra.filter((e) => e !== email))}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            {extra.length < MAX_EXTRA ? (
              <div className="flex gap-2">
                <Input
                  type="email"
                  value={draft}
                  placeholder={t("addPlaceholder")}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addEmail();
                    }
                  }}
                  className="max-w-sm"
                />
                <Button type="button" variant="outline" onClick={addEmail} disabled={!draft.trim()}>
                  <Plus className="mr-1 h-4 w-4" />
                  {t("add")}
                </Button>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">{t("recipientsHint", { max: MAX_EXTRA })}</p>
          </div>

          {/* Language */}
          <div className="flex flex-col gap-2">
            <Label>{t("language")}</Label>
            <div className="flex w-fit gap-1 rounded-xl border border-border/60 bg-muted/60 p-1">
              {LANGS.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setLanguage(l.code)}
                  className={cn(
                    "rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors",
                    language === l.code ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {l.label}
                </button>
              ))}
            </div>
            {suggestLocale ? (
              <button
                type="button"
                onClick={() => setLanguage(suggestLocale.code)}
                className="flex w-fit items-center gap-1.5 text-xs text-primary hover:underline"
              >
                <Sparkles className="h-3 w-3" />
                {t("suggestLanguage", { language: suggestLocale.label })}
              </button>
            ) : null}
          </div>

          {/* What's inside */}
          <div className="rounded-xl bg-muted/40 p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("includesTitle")}</p>
            <ul className="grid gap-1.5 text-xs sm:grid-cols-2">
              {(["incTotal", "incPayments", "incProfit", "incTop", "incTeam", "incAlerts"] as const).map((k) => (
                <li key={k} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  {t(k)}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={sendSample}
            disabled={sending || !enabled || dirty}
            title={dirty ? t("saveFirst") : undefined}
          >
            <Send className="mr-1.5 h-4 w-4" />
            {sending ? t("sending") : t("sendSample")}
          </Button>
          <Button type="button" onClick={save} disabled={!dirty || saving} loading={saving}>
            {saving ? t("saving") : t("save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
