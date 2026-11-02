"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FileSpreadsheet, UploadCloud } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { normalizeDateValue, normalizeText } from "@/lib/import/medicine-import-fields";
import { parseSpreadsheetFile, ImportParseError, type ParsedSheet } from "@/lib/import/spreadsheet-parser";
import { createPurchase } from "@/lib/actions/purchases";
import { formatCurrency } from "@/lib/utils";

type Supplier = { id: number; name: string };
type Medicine = { id: number; name: string; gst_percent: number | null };

type FieldKey = "medicine" | "batch" | "expiry" | "qty" | "free" | "mrp" | "rate" | "discount" | "gst";

// Header names seen in supplier bills and other billing software exports, best match first.
const ALIASES: Record<FieldKey, string[]> = {
  medicine: ["medicine name", "item name", "product name", "product", "item", "medicine", "particulars", "description", "name"],
  batch: ["batch no", "batch number", "batch", "lot no"],
  expiry: ["expiry date", "expiry", "exp date", "exp", "expiration"],
  qty: ["quantity", "qty", "billed qty", "pack qty", "units"],
  free: ["free quantity", "free qty", "free", "bonus"],
  mrp: ["mrp", "m r p", "max retail price"],
  rate: ["purchase rate", "purchase price", "unit cost", "cost price", "cost", "rate", "ptr", "pts", "net rate"],
  discount: ["discount percent", "discount", "disc", "dis"],
  gst: ["gst percent", "gst", "tax percent", "tax", "igst"],
};

// Words that make a loose (partial) header match wrong, e.g. "Free Qty" is not the billed quantity.
const EXCLUDE: Partial<Record<FieldKey, string[]>> = {
  medicine: ["supplier", "party", "company", "manufacturer", "batch"],
  qty: ["free", "bonus"],
  rate: ["sale", "selling", "mrp"],
  discount: ["free"],
};

const REQUIRED: FieldKey[] = ["medicine", "batch", "expiry", "qty", "rate"];

function autoMap(headers: string[]): Partial<Record<FieldKey, string>> {
  const normalized = headers.map((h) => ({ header: h, norm: normalizeText(h) }));
  const used = new Set<string>();
  const result: Partial<Record<FieldKey, string>> = {};
  // Required fields first so a shared word (e.g. "name") can't steal a column from them.
  const order: FieldKey[] = [...REQUIRED, "free", "mrp", "discount", "gst"];
  for (const key of order) {
    for (const alias of ALIASES[key]) {
      const a = normalizeText(alias);
      const hit = normalized.find((h) => !used.has(h.header) && h.norm === a);
      if (hit) {
        result[key] = hit.header;
        used.add(hit.header);
        break;
      }
    }
    if (result[key]) continue;
    for (const alias of ALIASES[key]) {
      const a = normalizeText(alias);
      if (a.length < 3) continue;
      const hit = normalized.find(
        (h) => !used.has(h.header) && h.norm.includes(a) && !EXCLUDE[key]?.some((w) => h.norm.includes(w)),
      );
      if (hit) {
        result[key] = hit.header;
        used.add(hit.header);
        break;
      }
    }
  }
  return result;
}

function toNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const n = Number(String(raw).replace(/[₹,%\s]/g, "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

type Line = {
  rowNumber: number;
  name: string;
  medicineId: number | null;
  batchNo: string;
  expiryDate: string | null;
  quantity: number | null;
  freeQuantity: number;
  mrp: number;
  discountPercent: number;
  unitCost: number | null;
  gstPercent: number;
  problem: "unknownMedicine" | "missingBatch" | "badExpiry" | "expired" | "badQuantity" | "badRate" | null;
};

export function ImportPurchaseDialog({
  suppliers,
  medicines,
  trigger,
}: {
  suppliers: Supplier[];
  medicines: Medicine[];
  trigger: React.ReactElement;
}) {
  const t = useTranslations("Purchases");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [fileName, setFileName] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [gstInclusive, setGstInclusive] = useState(true);
  const [unpaid, setUnpaid] = useState(false);
  const [mapping, setMapping] = useState<Partial<Record<FieldKey, string>>>({});
  const [pending, startTransition] = useTransition();

  const byName = useMemo(() => {
    // Two medicines with the same name can't be told apart from a sheet, so those names are left out (the line is
    // skipped as "not in your list" rather than stocked against a guess).
    const map = new Map<string, Medicine>();
    const ambiguous = new Set<string>();
    for (const m of medicines) {
      const key = normalizeText(m.name);
      if (map.has(key)) ambiguous.add(key);
      else map.set(key, m);
    }
    for (const key of ambiguous) map.delete(key);
    return map;
  }, [medicines]);

  const lines: Line[] = useMemo(() => {
    if (!sheet) return [];
    const today = new Date().toISOString().slice(0, 10);
    const cell = (row: Record<string, unknown>, key: FieldKey) => (mapping[key] ? row[mapping[key] as string] : null);
    return sheet.rows.map((row, i) => {
      const name = String(cell(row, "medicine") ?? "").trim();
      const med = name ? byName.get(normalizeText(name)) : undefined;
      const batchNo = String(cell(row, "batch") ?? "").trim();
      const expiryDate = normalizeDateValue(cell(row, "expiry"));
      const quantity = toNumber(cell(row, "qty"));
      const unitCost = toNumber(cell(row, "rate"));
      const gst = toNumber(cell(row, "gst"));
      let problem: Line["problem"] = null;
      if (!med) problem = "unknownMedicine";
      else if (!batchNo) problem = "missingBatch";
      else if (!expiryDate) problem = "badExpiry";
      else if (expiryDate < today) problem = "expired";
      else if (quantity === null || quantity < 0 || !Number.isInteger(quantity)) problem = "badQuantity";
      else if (unitCost === null || unitCost < 0) problem = "badRate";
      const free = toNumber(cell(row, "free"));
      return {
        rowNumber: i + 2,
        name,
        medicineId: med?.id ?? null,
        batchNo,
        expiryDate,
        quantity,
        freeQuantity: free !== null && free >= 0 ? Math.floor(free) : 0,
        mrp: Math.max(0, toNumber(cell(row, "mrp")) ?? 0),
        discountPercent: Math.min(100, Math.max(0, toNumber(cell(row, "discount")) ?? 0)),
        unitCost,
        gstPercent: Math.min(100, Math.max(0, gst ?? med?.gst_percent ?? 0)),
        problem,
      };
    });
  }, [sheet, mapping, byName]);

  const good = lines.filter((l) => !l.problem);
  const bad = lines.filter((l) => l.problem);
  const total = good.reduce((sum, l) => sum + (l.unitCost ?? 0) * (l.quantity ?? 0) * (1 - l.discountPercent / 100), 0);
  const missingRequired = REQUIRED.filter((k) => !mapping[k]);

  function reset() {
    setSheet(null);
    setFileName("");
    setMapping({});
    setInvoiceNumber("");
    setGstInclusive(true);
    setUnpaid(false);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = await parseSpreadsheetFile(file);
      setSheet(parsed);
      setFileName(file.name);
      setMapping(autoMap(parsed.headers));
    } catch (e) {
      toast.error(e instanceof ImportParseError ? t(`import.error.${e.code}`) : t("import.error.unreadableFile"));
    }
  }

  function save() {
    if (!supplierId || good.length === 0) return;
    startTransition(async () => {
      const result = await createPurchase({
        supplierId: Number(supplierId),
        invoiceNumber: invoiceNumber.trim(),
        purchaseDate,
        isGstInclusive: gstInclusive,
        // null = paid in full; 0 = nothing paid yet, so the whole bill is added to what you owe this supplier.
        amountPaid: unpaid ? 0 : null,
        items: good.map((l) => ({
          medicineId: l.medicineId as number,
          batchNo: l.batchNo,
          expiryDate: l.expiryDate as string,
          quantity: l.quantity as number,
          freeQuantity: l.freeQuantity,
          mrp: l.mrp,
          discountPercent: l.discountPercent,
          schemePercent: 0,
          unitCost: l.unitCost as number,
          gstPercent: l.gstPercent,
        })),
      });
      if (result.error) {
        toast.error(result.error === "expiredBatch" ? t("errorExpiredBatch") : t("errorSaveFailed"));
        return;
      }
      toast.success(t("import.done", { count: good.length }));
      setOpen(false);
      reset();
      router.push("/dashboard/purchases");
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <div className="shrink-0 border-b border-border bg-card p-5 pr-12 sm:p-6">
          <DialogHeader>
            <DialogTitle>{t("import.title")}</DialogTitle>
            <DialogDescription>{t("import.description")}</DialogDescription>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          {!sheet ? (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-10 text-center hover:bg-muted/40">
              <UploadCloud className="size-8 text-muted-foreground" />
              <span className="text-sm font-medium">{t("import.pick")}</span>
              <span className="text-xs text-muted-foreground">{t("import.columnsHint")}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="sr-only"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          ) : (
            <>
              <div className="flex items-center gap-2 text-sm">
                <FileSpreadsheet className="size-4 text-muted-foreground" />
                <span className="min-w-0 truncate font-medium">{fileName}</span>
                <Button type="button" variant="ghost" size="sm" onClick={reset}>
                  {t("import.change")}
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="imp-supplier">{t("import.supplier")}</Label>
                  <select
                    id="imp-supplier"
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  >
                    <option value="">{t("import.chooseSupplier")}</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="imp-invoice">{t("import.invoice")}</Label>
                  <Input id="imp-invoice" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="imp-date">{t("import.date")}</Label>
                  <Input id="imp-date" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={gstInclusive} onChange={(e) => setGstInclusive(e.target.checked)} />
                  <span>
                    {t("import.gstInclusive")}
                    <span className="block text-xs text-muted-foreground">{t("import.gstInclusiveHint")}</span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={unpaid} onChange={(e) => setUnpaid(e.target.checked)} />
                  <span>
                    {t("import.unpaid")}
                    <span className="block text-xs text-muted-foreground">{t("import.unpaidHint")}</span>
                  </span>
                </label>
              </div>

              {missingRequired.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
                  <p className="text-sm font-medium">{t("import.mapMissing")}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {missingRequired.map((key) => (
                      <div key={key} className="space-y-1">
                        <Label htmlFor={`imp-map-${key}`} className="text-xs">
                          {t(`import.field.${key}`)}
                        </Label>
                        <select
                          id={`imp-map-${key}`}
                          value=""
                          onChange={(e) => setMapping((m) => ({ ...m, [key]: e.target.value }))}
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                        >
                          <option value="">{t("import.chooseColumn")}</option>
                          {sheet.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant="secondary">{t("import.ready", { count: good.length })}</Badge>
                    {bad.length > 0 ? <Badge variant="destructive">{t("import.skipped", { count: bad.length })}</Badge> : null}
                    <span className="text-muted-foreground">{t("import.total", { amount: formatCurrency(total) })}</span>
                  </div>

                  {bad.length > 0 ? (
                    <div className="rounded-lg border border-border">
                      <p className="border-b border-border px-3 py-2 text-xs font-semibold text-muted-foreground">
                        {t("import.skippedNote")}
                      </p>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-14">{t("import.row")}</TableHead>
                            <TableHead>{t("import.field.medicine")}</TableHead>
                            <TableHead>{t("import.reason")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {bad.slice(0, 50).map((l) => (
                            <TableRow key={l.rowNumber}>
                              <TableCell>{l.rowNumber}</TableCell>
                              <TableCell className="max-w-[16rem] truncate">{l.name || "-"}</TableCell>
                              <TableCell className="text-destructive">{t(`import.problem.${l.problem}`)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : null}

                  {good.length > 0 ? (
                    <div className="rounded-lg border border-border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("import.field.medicine")}</TableHead>
                            <TableHead>{t("import.field.batch")}</TableHead>
                            <TableHead>{t("import.field.expiry")}</TableHead>
                            <TableHead className="text-right">{t("import.field.qty")}</TableHead>
                            <TableHead className="text-right">{t("import.field.rate")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {good.slice(0, 8).map((l) => (
                            <TableRow key={l.rowNumber}>
                              <TableCell className="max-w-[14rem] truncate">{l.name}</TableCell>
                              <TableCell>{l.batchNo}</TableCell>
                              <TableCell>{l.expiryDate}</TableCell>
                              <TableCell className="text-right">{l.quantity}</TableCell>
                              <TableCell className="text-right">{l.unitCost}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      {good.length > 8 ? (
                        <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                          {t("import.more", { count: good.length - 8 })}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t border-border bg-card p-4 sm:px-6">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            {t("import.cancel")}
          </Button>
          <Button type="button" onClick={save} disabled={pending || !supplierId || good.length === 0 || missingRequired.length > 0}>
            {pending ? t("import.saving") : t("import.save", { count: good.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
