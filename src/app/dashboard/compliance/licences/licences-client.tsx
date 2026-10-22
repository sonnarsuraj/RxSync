"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deleteLicence, saveLicence } from "@/lib/actions/compliance";
import { licenceStatus, type LicenceStatus } from "@/lib/licence-status";
import { formatDate } from "@/lib/utils";
import { EmptyState, ReadOnlyNote } from "../compliance-ui";

export type LicenceRow = { id: number; licence_type: string; number: string; issued_on: string | null; expires_on: string; notes: string | null };

const PRESETS = ["Retail Drug Licence (Form 20/21)", "Wholesale Drug Licence (Form 20B/21B)", "Schedule X Licence (Form 20F)", "GST Registration", "FSSAI", "Shop & Establishment", "Pharmacist Registration"];

const VARIANT: Record<LicenceStatus, "success" | "warning" | "destructive"> = { valid: "success", expiring: "warning", expired: "destructive" };

type Draft = { id?: number; licenceType: string; number: string; issuedOn: string; expiresOn: string; notes: string };
const EMPTY: Draft = { licenceType: "", number: "", issuedOn: "", expiresOn: "", notes: "" };

export function LicencesClient({ rows, canWrite }: { rows: LicenceRow[]; canWrite: boolean }) {
  const t = useTranslations("Compliance");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);

  const statusLabel = (s: LicenceStatus, days: number) =>
    s === "expired" ? t("licenceExpired", { days: Math.abs(days) }) : s === "expiring" ? (days === 0 ? t("licenceExpiresToday") : t("licenceExpiringIn", { days })) : t("licenceValid");

  const errorText = (code: string) => (code === "invalidInput" ? t("errInvalid") : code === "forbidden" ? t("errForbidden") : t("errSave"));

  const save = () => {
    if (!draft) return;
    startTransition(async () => {
      const res = await saveLicence({
        id: draft.id,
        licenceType: draft.licenceType,
        number: draft.number,
        issuedOn: draft.issuedOn,
        expiresOn: draft.expiresOn,
        notes: draft.notes,
      });
      if (!res.success) return void toast.error(errorText(res.error));
      toast.success(t("saved"));
      setDraft(null);
      router.refresh();
    });
  };
  const remove = (id: number) => {
    if (!window.confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const res = await deleteLicence(id);
      if (!res.success) return void toast.error(errorText(res.error));
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {!canWrite ? <ReadOnlyNote /> : null}
      {canWrite ? (
        <div className="flex justify-end">
          <Button type="button" className="h-10 gap-1.5 whitespace-nowrap" onClick={() => setDraft(EMPTY)}>
            <Plus className="h-4 w-4" />
            {t("addLicence")}
          </Button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState>{t("licencesEmpty")}</EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => {
            const st = licenceStatus(r.expires_on);
            return (
              <li key={r.id} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium leading-snug">{r.licence_type}</p>
                    <p className="truncate text-sm text-muted-foreground tabular-nums">{r.number}</p>
                  </div>
                  <Badge variant={VARIANT[st.status]}>{statusLabel(st.status, st.daysLeft)}</Badge>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 text-xs">
                  <dt className="text-muted-foreground">{t("issuedOn")}</dt>
                  <dd className="text-right tabular-nums">{r.issued_on ? formatDate(r.issued_on) : "-"}</dd>
                  <dt className="text-muted-foreground">{t("expiresOn")}</dt>
                  <dd className="text-right font-medium tabular-nums">{formatDate(r.expires_on)}</dd>
                </dl>
                {r.notes ? <p className="text-xs text-muted-foreground">{r.notes}</p> : null}
                {canWrite ? (
                  <div className="mt-auto flex justify-end gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 whitespace-nowrap max-sm:h-10"
                      onClick={() => setDraft({ id: r.id, licenceType: r.licence_type, number: r.number, issuedOn: r.issued_on ?? "", expiresOn: r.expires_on, notes: r.notes ?? "" })}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t("edit")}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="gap-1.5 whitespace-nowrap text-destructive max-sm:h-10" disabled={pending} onClick={() => remove(r.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                      {t("delete")}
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
                save();
              }}
            >
              <DialogHeader>
                <DialogTitle>{draft.id ? t("editLicence") : t("addLicence")}</DialogTitle>
                <DialogDescription>{t("licenceFormHint")}</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="lic-type" className="text-xs">{t("licenceType")}</Label>
                <Input id="lic-type" list="lic-presets" value={draft.licenceType} onChange={(e) => setDraft({ ...draft, licenceType: e.target.value })} maxLength={120} required className="h-10" />
                <datalist id="lic-presets">
                  {PRESETS.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="lic-no" className="text-xs">{t("licenceNumber")}</Label>
                <Input id="lic-no" value={draft.number} onChange={(e) => setDraft({ ...draft, number: e.target.value })} maxLength={80} required className="h-10" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="lic-issued" className="text-xs">{t("issuedOn")}</Label>
                  <Input id="lic-issued" type="date" value={draft.issuedOn} onChange={(e) => setDraft({ ...draft, issuedOn: e.target.value })} className="h-10" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="lic-exp" className="text-xs">{t("expiresOn")}</Label>
                  <Input id="lic-exp" type="date" value={draft.expiresOn} onChange={(e) => setDraft({ ...draft, expiresOn: e.target.value })} required className="h-10" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="lic-notes" className="text-xs">{t("notes")}</Label>
                <Input id="lic-notes" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} maxLength={500} className="h-10" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" className="h-10" onClick={() => setDraft(null)}>
                  {t("cancel")}
                </Button>
                <Button type="submit" className="h-10" disabled={pending || !draft.licenceType.trim() || !draft.number.trim() || !draft.expiresOn} loading={pending}>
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
