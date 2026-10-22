"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addPromise, setPromiseStatus } from "@/lib/actions/customers-plus";
import { effectiveStatus, todayKeyIST, type PromiseStatus } from "@/lib/promises";
import { formatCurrency } from "@/lib/utils";

export type PromiseItem = {
  id: number;
  promised_amount: number;
  promised_on: string;
  status: PromiseStatus;
  note: string | null;
};

const BADGE: Record<PromiseStatus, "success" | "warning" | "destructive" | "secondary"> = {
  pending: "warning",
  kept: "success",
  missed: "destructive",
  cancelled: "secondary",
};

const dateLabel = (key: string) =>
  new Date(`${key.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });

export function PromiseCard({ customerId, promises, today }: { customerId: number; promises: PromiseItem[]; today: string }) {
  const t = useTranslations("CustomersPlus");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const minDate = today || todayKeyIST();

  const errorText = (code: string) => (code === "pastDate" ? t("errPastDate") : code === "invalidInput" ? t("errInvalid") : t("errSave"));

  const add = () => {
    startTransition(async () => {
      const res = await addPromise({ customerId, amount: Number(amount), promisedOn: date, note });
      if (!res.success) return void toast.error(errorText(res.error));
      toast.success(t("promiseAdded"));
      setAmount("");
      setDate("");
      setNote("");
      router.refresh();
    });
  };

  const mark = (id: number, status: PromiseStatus) => {
    startTransition(async () => {
      const res = await setPromiseStatus(id, status);
      if (!res.success) return void toast.error(errorText(res.error));
      router.refresh();
    });
  };

  const amountNum = Number(amount);
  const canAdd = amountNum > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= minDate;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("promiseTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          className="grid gap-3 sm:grid-cols-[9rem_10rem_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (canAdd) add();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pr-amount" className="text-xs">{t("promiseAmount")}</Label>
            <Input id="pr-amount" type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 tabular-nums sm:h-10" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pr-date" className="text-xs">{t("promiseDate")}</Label>
            <Input id="pr-date" type="date" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} className="h-11 sm:h-10" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pr-note" className="text-xs">{t("promiseNote")}</Label>
            <Input id="pr-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("promiseNotePlaceholder")} className="h-11 sm:h-10" />
          </div>
          <Button type="submit" disabled={pending || !canAdd} loading={pending} className="h-11 whitespace-nowrap sm:h-10">
            {t("promiseAdd")}
          </Button>
        </form>

        {promises.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("promiseEmpty")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {promises.map((p) => {
              const eff = effectiveStatus(p.status, p.promised_on, today);
              return (
                <li key={p.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold tabular-nums">{formatCurrency(Number(p.promised_amount))}</span>
                      <span className="text-muted-foreground">{t("promiseBy", { date: dateLabel(p.promised_on) })}</span>
                      <Badge variant={BADGE[eff]}>{t(`status_${eff}`)}</Badge>
                    </p>
                    {p.note ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{p.note}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.status === "pending" ? (
                      <>
                        <Button type="button" size="sm" variant="outline" disabled={pending} className="h-10 whitespace-nowrap sm:h-8" onClick={() => mark(p.id, "kept")}>
                          {t("markKept")}
                        </Button>
                        {eff === "pending" ? (
                          <Button type="button" size="sm" variant="outline" disabled={pending} className="h-10 whitespace-nowrap sm:h-8" onClick={() => mark(p.id, "missed")}>
                            {t("markMissed")}
                          </Button>
                        ) : null}
                        <Button type="button" size="sm" variant="ghost" disabled={pending} className="h-10 whitespace-nowrap sm:h-8" onClick={() => mark(p.id, "cancelled")}>
                          {t("markCancelled")}
                        </Button>
                      </>
                    ) : (
                      <Button type="button" size="sm" variant="ghost" disabled={pending} className="h-10 whitespace-nowrap sm:h-8" onClick={() => mark(p.id, "pending")}>
                        {t("reopen")}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
