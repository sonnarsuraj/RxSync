"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deleteCheque, postChequeToLedger, saveCheque, setChequeStatus } from "@/lib/actions/accounts";
import {
  CHEQUE_CSV_HEADER,
  chequeCsvRows,
  chipCounts,
  dueBucket,
  filterCheques,
  nextStatuses,
  PARTY_TYPES,
  totalsByDirection,
  type ChequeDirection,
  type ChequeStatus,
} from "@/lib/cheques";
import { formatCurrency, formatDate } from "@/lib/utils";
import { CsvButton } from "../../insights/_shared/csv-button";
import { Chip, Empty, ReadOnlyNote, Stat, useErrorText } from "../accounts-ui";

export type ChequeRow = {
  id: number;
  direction: ChequeDirection;
  party_type: (typeof PARTY_TYPES)[number];
  party_id: number | null;
  party_name: string;
  cheque_no: string;
  bank: string | null;
  amount: number | string;
  cheque_date: string;
  status: ChequeStatus;
  notes: string | null;
};

const VARIANT: Record<ChequeStatus, "success" | "warning" | "destructive" | "secondary"> = {
  pending: "warning",
  deposited: "secondary",
  cleared: "success",
  bounced: "destructive",
  cancelled: "secondary",
};

type Draft = { id?: number; direction: ChequeDirection; partyType: (typeof PARTY_TYPES)[number]; partyName: string; chequeNo: string; bank: string; amount: string; chequeDate: string; notes: string };

export function ChequesClient({ rows, today, canWrite }: { rows: ChequeRow[]; today: string; canWrite: boolean }) {
  const t = useTranslations("Accounts");
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [direction, setDirection] = useState<ChequeDirection | "all">("all");
  const [status, setStatus] = useState<ChequeStatus | "all">("all");
  const [due, setDue] = useState<"all" | "overdue" | "thisWeek">("all");
  const [draft, setDraft] = useState<Draft | null>(null);

  const filtered = useMemo(() => filterCheques(rows, { direction, status, due }, today), [rows, direction, status, due, today]);
  const totals = useMemo(() => totalsByDirection(rows), [rows]);
  const chips = useMemo(() => chipCounts(rows, today), [rows, today]);

  const blank = (): Draft => ({ direction: direction === "issued" ? "issued" : "received", partyType: "customer", partyName: "", chequeNo: "", bank: "", amount: "", chequeDate: today, notes: "" });

  const save = () => {
    if (!draft) return;
    startTransition(async () => {
      const res = await saveCheque({ id: draft.id, direction: draft.direction, partyType: draft.partyType, partyName: draft.partyName, chequeNo: draft.chequeNo, bank: draft.bank, amount: Number(draft.amount), chequeDate: draft.chequeDate, notes: draft.notes });
      if (!res.success) return void toast.error(errorText(res.error));
      toast.success(t("saved"));
      setDraft(null);
      router.refresh();
    });
  };
  const move = (id: number, to: ChequeStatus) =>
    startTransition(async () => {
      const res = await setChequeStatus(id, to);
      if (!res.success) return void toast.error(errorText(res.error));
      // A cleared cheque is money moved: offer to record it on the party's account (never automatic, so a payment the
      // owner already recorded by hand is not counted twice).
      const row = rows.find((x) => x.id === id);
      const relevant = row && to === "cleared" && ((row.direction === "received" && row.party_type === "customer") || (row.direction === "issued" && row.party_type === "supplier"));
      if (relevant && window.confirm(t(row.direction === "received" ? "chequePostAskCustomer" : "chequePostAskSupplier", { amount: formatCurrency(Number(row.amount)), name: row.party_name }))) {
        const posted = await postChequeToLedger(id);
        if (posted.success) toast.success(t("chequePosted", { amount: formatCurrency(posted.amount), name: posted.party }));
        else toast.error(t(`chequePostFail_${posted.error}` as never));
      }
      router.refresh();
    });
  const remove = (id: number) => {
    if (!window.confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const res = await deleteCheque(id);
      if (!res.success) return void toast.error(errorText(res.error));
      router.refresh();
    });
  };

  const statusLabel = (s: string) => t(`status_${s}` as never);
  const valid = draft && draft.partyName.trim() && draft.chequeNo.trim() && Number(draft.amount) > 0 && draft.chequeDate;

  return (
    <div className="flex flex-col gap-4">
      {!canWrite ? <ReadOnlyNote /> : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label={t("receivedOpen")} value={formatCurrency(totals.received.open)} tone="good" />
        <Stat label={t("issuedOpen")} value={formatCurrency(totals.issued.open)} tone="warn" />
        <Stat label={t("receivedBounced")} value={formatCurrency(totals.received.bounced)} tone={totals.received.bounced > 0 ? "bad" : undefined} />
        <Stat label={t("issuedBounced")} value={formatCurrency(totals.issued.bounced)} tone={totals.issued.bounced > 0 ? "bad" : undefined} />
      </div>

      <div className="flex flex-col gap-2">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <Chip active={direction === "all"} onClick={() => setDirection("all")}>{t("dirAll")}</Chip>
          <Chip active={direction === "received"} onClick={() => setDirection("received")}>{t("dir_received")}</Chip>
          <Chip active={direction === "issued"} onClick={() => setDirection("issued")}>{t("dir_issued")}</Chip>
          <span className="mx-1 w-px shrink-0 bg-border" aria-hidden />
          <Chip active={due === "overdue"} onClick={() => setDue(due === "overdue" ? "all" : "overdue")}>{t("chipOverdue", { count: chips.overdue })}</Chip>
          <Chip active={due === "thisWeek"} onClick={() => setDue(due === "thisWeek" ? "all" : "thisWeek")}>{t("chipThisWeek", { count: chips.thisWeek })}</Chip>
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <Chip active={status === "all"} onClick={() => setStatus("all")}>{t("statusAll")}</Chip>
          {(["pending", "deposited", "cleared", "bounced", "cancelled"] as const).map((s) => (
            <Chip key={s} active={status === s} onClick={() => setStatus(s)}>{statusLabel(s)}</Chip>
          ))}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <CsvButton filename="cheques.csv" header={CHEQUE_CSV_HEADER} rows={chequeCsvRows(filtered)} label={t("exportCsv")} />
          {canWrite ? (
            <Button type="button" className="h-10 gap-1.5 whitespace-nowrap" onClick={() => setDraft(blank())}>
              <Plus className="size-4" /> {t("addCheque")}
            </Button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Empty>{rows.length === 0 ? t("chequesEmpty") : t("noMatch")}</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((r) => {
            const bucket = dueBucket(r, today);
            return (
              <li key={r.id} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium leading-snug">{r.party_name}</p>
                    <p className="truncate text-xs text-muted-foreground tabular-nums">
                      {t(`dir_${r.direction}` as never)} · #{r.cheque_no}
                      {r.bank ? ` · ${r.bank}` : ""}
                    </p>
                  </div>
                  <Badge variant={VARIANT[r.status]}>{statusLabel(r.status)}</Badge>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <p className="text-lg font-semibold tabular-nums">{formatCurrency(Number(r.amount))}</p>
                  <p className="text-right text-xs tabular-nums">
                    <span className="text-muted-foreground">{formatDate(r.cheque_date)}</span>
                    {bucket === "overdue" ? <span className="ml-1.5 font-medium text-red-700 dark:text-red-300">{t("overdue")}</span> : null}
                    {bucket === "today" ? <span className="ml-1.5 font-medium text-amber-800 dark:text-amber-200">{t("dueToday")}</span> : null}
                  </p>
                </div>
                {r.notes ? <p className="text-xs text-muted-foreground">{r.notes}</p> : null}
                {canWrite ? (
                  <div className="mt-auto flex flex-wrap items-center justify-end gap-1">
                    {nextStatuses(r.status).map((s) => (
                      <Button key={s} type="button" variant="outline" size="sm" className="whitespace-nowrap max-sm:h-10" disabled={pending} onClick={() => move(r.id, s)}>
                        {t(`mark_${s}` as never)}
                      </Button>
                    ))}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 whitespace-nowrap max-sm:h-10"
                      aria-label={t("edit")}
                      onClick={() => setDraft({ id: r.id, direction: r.direction, partyType: r.party_type, partyName: r.party_name, chequeNo: r.cheque_no, bank: r.bank ?? "", amount: String(r.amount), chequeDate: r.cheque_date, notes: r.notes ?? "" })}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="gap-1.5 whitespace-nowrap text-destructive max-sm:h-10" aria-label={t("delete")} disabled={pending} onClick={() => remove(r.id)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          {draft ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (valid) save();
              }}
            >
              <DialogHeader>
                <DialogTitle>{draft.id ? t("editCheque") : t("addCheque")}</DialogTitle>
                <DialogDescription>{t("chequeFormHint")}</DialogDescription>
              </DialogHeader>
              <div className="flex gap-1.5">
                <Chip active={draft.direction === "received"} onClick={() => setDraft({ ...draft, direction: "received" })}>{t("dir_received")}</Chip>
                <Chip active={draft.direction === "issued"} onClick={() => setDraft({ ...draft, direction: "issued" })}>{t("dir_issued")}</Chip>
              </div>
              <div className="flex gap-1.5">
                {PARTY_TYPES.map((p) => (
                  <Chip key={p} active={draft.partyType === p} onClick={() => setDraft({ ...draft, partyType: p })}>{t(`party_${p}` as never)}</Chip>
                ))}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pdc-party" className="text-xs">{t("partyName")}</Label>
                <Input id="pdc-party" value={draft.partyName} onChange={(e) => setDraft({ ...draft, partyName: e.target.value })} maxLength={160} required className="h-10" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pdc-no" className="text-xs">{t("chequeNo")}</Label>
                  <Input id="pdc-no" value={draft.chequeNo} onChange={(e) => setDraft({ ...draft, chequeNo: e.target.value })} maxLength={40} required className="h-10" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pdc-bank" className="text-xs">{t("bank")}</Label>
                  <Input id="pdc-bank" value={draft.bank} onChange={(e) => setDraft({ ...draft, bank: e.target.value })} maxLength={80} className="h-10" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="pdc-amt" className="text-xs">{t("amount")}</Label>
                  <Input id="pdc-amt" type="number" inputMode="decimal" min={0.01} step="0.01" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} required className="h-10 tabular-nums" />
                </div>
                <div className="flex flex-col gap-1.5 max-sm:col-span-2">
                  <Label htmlFor="pdc-date" className="text-xs">{t("chequeDate")}</Label>
                  <Input id="pdc-date" type="date" value={draft.chequeDate} onChange={(e) => setDraft({ ...draft, chequeDate: e.target.value })} required className="h-10" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pdc-notes" className="text-xs">{t("notes")}</Label>
                <Input id="pdc-notes" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} maxLength={500} className="h-10" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" className="h-10" onClick={() => setDraft(null)}>{t("cancel")}</Button>
                <Button type="submit" className="h-10" disabled={pending || !valid} loading={pending}>{t("save")}</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
