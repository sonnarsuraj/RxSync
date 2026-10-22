"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addDisposal, deleteDisposal } from "@/lib/actions/compliance";
import { formatDate } from "@/lib/utils";
import { CsvButton, EmptyState, PrintButton, PrintSheet, ReadOnlyNote } from "../compliance-ui";

export type DisposalRow = { id: number; disposed_on: string; medicine_name: string; batch_no: string | null; quantity: number; reason: string; method: string | null; witness: string | null; notes: string | null };

const REASONS = ["Expired", "Damaged", "Broken / spilled", "Recalled", "Other"];
const METHODS = ["Returned to supplier", "Incineration", "Municipal biomedical waste", "Crushed and discarded"];

type Draft = { disposedOn: string; medicineName: string; batchNo: string; quantity: string; reason: string; method: string; witness: string; notes: string };

export function DisposalClient({ rows, canWrite, storeName, fromKey, toKey, todayKey }: { rows: DisposalRow[]; canWrite: boolean; storeName: string; fromKey: string; toKey: string; todayKey: string }) {
  const t = useTranslations("Compliance");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const blank: Draft = { disposedOn: todayKey, medicineName: "", batchNo: "", quantity: "", reason: "Expired", method: "", witness: "", notes: "" };
  const [draft, setDraft] = useState<Draft | null>(null);

  const errorText = (code: string) => (code === "invalidInput" ? t("errInvalid") : code === "forbidden" ? t("errForbidden") : t("errSave"));
  const qty = Number(draft?.quantity);

  const save = () => {
    if (!draft) return;
    startTransition(async () => {
      const res = await addDisposal({ ...draft, quantity: qty });
      if (!res.success) return void toast.error(errorText(res.error));
      toast.success(t("saved"));
      setDraft(null);
      router.refresh();
    });
  };
  const remove = (id: number) => {
    if (!window.confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const res = await deleteDisposal(id);
      if (!res.success) return void toast.error(errorText(res.error));
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {!canWrite ? <ReadOnlyNote /> : null}
      <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground print:hidden">{t("disposalNoStock")}</p>
      <div className="rx-no-print flex flex-wrap items-center justify-between gap-2 print:hidden">
        {canWrite ? (
          <Button type="button" className="h-10 gap-1.5 whitespace-nowrap" onClick={() => setDraft(blank)}>
            <Plus className="h-4 w-4" />
            {t("addDisposal")}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <CsvButton
            filename={`disposal-register_${fromKey}_${toKey}.csv`}
            headers={[t("colDate"), t("colMedicine"), t("colBatch"), t("colQty"), t("reason"), t("method"), t("witness"), t("notes")]}
            rows={rows.map((r) => [formatDate(r.disposed_on), r.medicine_name, r.batch_no ?? "", r.quantity, r.reason, r.method ?? "", r.witness ?? "", r.notes ?? ""])}
            disabled={rows.length === 0}
          />
          <PrintButton />
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState>{t("disposalEmpty")}</EmptyState>
      ) : (
        <PrintSheet title={t("disposal")} subtitle={`${fromKey} to ${toKey}`} storeName={storeName} landscape>
          <ul className="flex flex-col gap-2 md:hidden print:hidden">
            {rows.map((r) => (
              <li key={r.id} className="rounded-lg border border-border bg-card p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.medicine_name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatDate(r.disposed_on)} · {t("colBatch")} {r.batch_no ?? "-"} · {r.quantity}
                    </p>
                  </div>
                  {canWrite ? (
                    <Button type="button" variant="ghost" size="icon" aria-label={t("delete")} className="h-10 w-10 shrink-0 text-destructive" disabled={pending} onClick={() => remove(r.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
                <p className="mt-1 text-xs">
                  {r.reason}
                  {r.method ? ` · ${r.method}` : ""}
                  {r.witness ? ` · ${t("witness")}: ${r.witness}` : ""}
                </p>
              </li>
            ))}
          </ul>
          <div className="rx-scroll hidden overflow-x-auto rounded-lg border border-border bg-card md:block print:block print:rounded-none print:border-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("colDate")}</th>
                  <th className="px-3 py-2 font-medium">{t("colMedicine")}</th>
                  <th className="px-3 py-2 font-medium">{t("colBatch")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("colQty")}</th>
                  <th className="px-3 py-2 font-medium">{t("reason")}</th>
                  <th className="px-3 py-2 font-medium">{t("method")}</th>
                  <th className="px-3 py-2 font-medium">{t("witness")}</th>
                  <th className="px-3 py-2 font-medium">{t("notes")}</th>
                  {canWrite ? <th className="w-10 px-3 py-2 print:hidden" /> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatDate(r.disposed_on)}</td>
                    <td className="px-3 py-2 font-medium">{r.medicine_name}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.batch_no ?? "-"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.quantity}</td>
                    <td className="px-3 py-2">{r.reason}</td>
                    <td className="px-3 py-2">{r.method ?? "-"}</td>
                    <td className="px-3 py-2">{r.witness ?? "-"}</td>
                    <td className="px-3 py-2">{r.notes ?? ""}</td>
                    {canWrite ? (
                      <td className="px-1 py-1 print:hidden">
                        <Button type="button" variant="ghost" size="icon" aria-label={t("delete")} className="h-8 w-8 text-destructive" disabled={pending} onClick={() => remove(r.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PrintSheet>
      )}

      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {draft ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <DialogHeader>
                <DialogTitle>{t("addDisposal")}</DialogTitle>
                <DialogDescription>{t("disposalNoStock")}</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dp-date" className="text-xs">{t("colDate")}</Label>
                  <Input id="dp-date" type="date" value={draft.disposedOn} max={todayKey} onChange={(e) => setDraft({ ...draft, disposedOn: e.target.value })} required className="h-10" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dp-qty" className="text-xs">{t("colQty")}</Label>
                  <Input id="dp-qty" type="number" inputMode="decimal" min="0" step="any" value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} required className="h-10" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="dp-med" className="text-xs">{t("colMedicine")}</Label>
                <Input id="dp-med" value={draft.medicineName} onChange={(e) => setDraft({ ...draft, medicineName: e.target.value })} maxLength={300} required className="h-10" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dp-batch" className="text-xs">{t("colBatch")}</Label>
                  <Input id="dp-batch" value={draft.batchNo} onChange={(e) => setDraft({ ...draft, batchNo: e.target.value })} maxLength={80} className="h-10" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dp-reason" className="text-xs">{t("reason")}</Label>
                  <Input id="dp-reason" list="dp-reasons" value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} maxLength={200} required className="h-10" />
                  <datalist id="dp-reasons">{REASONS.map((r) => <option key={r} value={r} />)}</datalist>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dp-method" className="text-xs">{t("method")}</Label>
                  <Input id="dp-method" list="dp-methods" value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value })} maxLength={200} className="h-10" />
                  <datalist id="dp-methods">{METHODS.map((r) => <option key={r} value={r} />)}</datalist>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dp-wit" className="text-xs">{t("witness")}</Label>
                  <Input id="dp-wit" value={draft.witness} onChange={(e) => setDraft({ ...draft, witness: e.target.value })} maxLength={120} className="h-10" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="dp-notes" className="text-xs">{t("notes")}</Label>
                <Input id="dp-notes" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} maxLength={500} className="h-10" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" className="h-10" onClick={() => setDraft(null)}>
                  {t("cancel")}
                </Button>
                <Button type="submit" className="h-10" disabled={pending || !draft.medicineName.trim() || !(qty > 0) || !draft.reason.trim()} loading={pending}>
                  {t("save")}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
