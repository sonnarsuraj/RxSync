"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { UploadCloud, FileSpreadsheet, Download } from "lucide-react";
import { cn } from "@/lib/utils";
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
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { GST_SLABS } from "./medicine-form-dialog";
import { medicineSchema, firstZodErrorCode } from "@/lib/validators";
import {
  MEDICINE_IMPORT_FIELDS,
  autoMapColumns,
  buildRowInput,
  needsGstChoice,
  normalizeText,
  MATCH_HIGH_CONFIDENCE_THRESHOLD,
  type MedicineFieldMappings,
  type MedicineImportFieldKey,
  type MedicineImportFieldSpec,
} from "@/lib/import/medicine-import-fields";
import { parseSpreadsheetFile, ImportParseError, type ParsedSheet } from "@/lib/import/spreadsheet-parser";
import { downloadSampleMedicineFile } from "@/lib/import/sample-file";
import { bulkImportMedicines, type BulkImportRow, type BulkImportResult } from "@/lib/actions/medicines";
import { createClient } from "@/lib/supabase/client";
import { invalidateStoreCompaniesCache } from "@/components/company-input";

const UNMAPPED = "__unmapped__";
const FIXED = "__fixed__";
const PREVIEW_ROW_COUNT = 8;

type Step = "upload" | "map" | "preview" | "result";

type RowClassification =
  | { rowNumber: number; status: "ready"; name: string; input: Record<string, unknown> }
  | { rowNumber: number; status: "duplicate"; name: string; input: Record<string, unknown> }
  | {
      rowNumber: number;
      status: "invalid";
      reasonKey: string;
      reasonParams?: Record<string, string | number>;
      input: Record<string, unknown>;
    };

/**
 * Turns a failed row's zod error into a specific, actionable reason instead of
 * a bare "Could not be saved" — most real-world bulk-import failures are a
 * single out-of-range or wrong-type cell (a typo'd GST%, a price pasted with
 * extra digits, a blank required column), and the field name + what was wrong
 * with it is usually enough for someone to go fix the actual spreadsheet cell.
 * `firstZodErrorCode` still wins first for the handful of fields with a named,
 * fully-custom message (e.g. `invalidGstPercent`); this only fills the gap for
 * everything else.
 */
function describeRowError(
  error: import("zod").ZodError,
  t: (key: string, params?: Record<string, string | number>) => string,
): { reasonKey: string; reasonParams?: Record<string, string | number> } {
  const known = firstZodErrorCode(error);
  if (known !== "invalidInput") return { reasonKey: known };

  const issue = error.issues[0];
  if (!issue) return { reasonKey: "errorImportRowFailed" };

  const fieldKey = String(issue.path[0] ?? "");
  const field = fieldKey ? t(fieldKey) : t("importReasonLabel");

  if (issue.code === "too_small" && "minimum" in issue) {
    return { reasonKey: "errorImportFieldTooSmall", reasonParams: { field, min: String(issue.minimum) } };
  }
  if (issue.code === "too_big" && "maximum" in issue) {
    return { reasonKey: "errorImportFieldTooLarge", reasonParams: { field, max: String(issue.maximum) } };
  }
  if (issue.code === "invalid_type" || issue.code === "custom") {
    return { reasonKey: "errorImportFieldInvalid", reasonParams: { field } };
  }
  return { reasonKey: "errorImportFieldInvalid", reasonParams: { field } };
}

/** Only a positive, finite quantity counts as importable stock — 0/blank/negative (a
 * data-quality artifact common in legacy exports) means "no opening batch for this row". */
function getStockQuantity(input: Record<string, unknown>): number | null {
  const raw = input.openingStock;
  if (raw === undefined || raw === null || raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function ImportMedicinesDialog({
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: {
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;

  const [step, setStep] = useState<Step>("upload");
  const [fileInputKey, setFileInputKey] = useState(0);
  const [isParsing, setIsParsing] = useState(false);
  const [isDownloadingSample, setIsDownloadingSample] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [mappings, setMappings] = useState<MedicineFieldMappings>({});
  const [matchScores, setMatchScores] = useState<Partial<Record<MedicineImportFieldKey, number>>>({});
  const [unmatchedHeaders, setUnmatchedHeaders] = useState<string[]>([]);
  const [openingStockExpiry, setOpeningStockExpiry] = useState("");
  const [mapError, setMapError] = useState<string | null>(null);
  const [existingNames, setExistingNames] = useState<Set<string> | null>(null);
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetToUpload() {
    setStep("upload");
    setSheet(null);
    setMappings({});
    setMatchScores({});
    setUnmatchedHeaders([]);
    setOpeningStockExpiry("");
    setMapError(null);
    setParseError(null);
    setSelectedFileName(null);
    setResult(null);
    setFileInputKey((k) => k + 1);
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      resetToUpload();
      // Refetch next open — the catalog may have changed since (e.g. this
      // same import, or a manual add elsewhere).
      setExistingNames(null);
      return;
    }
    if (existingNames) return;
    const supabase = createClient();
    supabase
      .from("medicines")
      .select("name")
      .eq("is_active", true)
      .then(({ data, error }) => {
        if (error) {
          // Duplicate-catalog matches in the preview would silently under-report
          // (not a data-integrity risk — bulkImportMedicines re-checks duplicates
          // server-side regardless — but the preview counts would mislead), so
          // surface it rather than quietly proceeding as if the catalog is empty.
          toast.error(t("errorImportDuplicateCheckFailed"));
          return;
        }
        setExistingNames(new Set((data ?? []).map((m) => normalizeText(m.name))));
      });
  }

  async function processFile(file: File) {
    setSelectedFileName(file.name);
    setParseError(null);
    setIsParsing(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const auto = autoMapColumns(parsed.headers);
      const initialMappings: MedicineFieldMappings = {};
      for (const key of Object.keys(auto.mapping) as MedicineImportFieldKey[]) {
        const header = auto.mapping[key];
        if (header) initialMappings[key] = { mode: "column", header };
      }
      setSheet(parsed);
      setMappings(initialMappings);
      setMatchScores(auto.scores);
      setUnmatchedHeaders(auto.unmatchedHeaders);
      setStep("map");
    } catch (err) {
      setParseError(err instanceof ImportParseError ? err.code : "unreadableFile");
    } finally {
      setIsParsing(false);
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    void processFile(file);
  }

  async function handleDownloadSample() {
    setIsDownloadingSample(true);
    try {
      await downloadSampleMedicineFile();
    } catch {
      toast.error(t("errorImportSampleDownloadFailed"));
    } finally {
      setIsDownloadingSample(false);
    }
  }

  function handleDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (isParsing) return;
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    void processFile(file);
  }

  function sourceValueFor(fieldKey: MedicineImportFieldKey): string {
    const mapping = mappings[fieldKey];
    if (!mapping || mapping.mode === "unmapped") return UNMAPPED;
    if (mapping.mode === "fixed") return FIXED;
    return mapping.header;
  }

  function handleSourceChange(fieldKey: MedicineImportFieldKey, value: string) {
    // A manual change is the user's own confirmation, not a guess anymore —
    // clear any auto-match score so the "please check this" badge goes away.
    setMatchScores((s) => {
      if (!(fieldKey in s)) return s;
      const next = { ...s };
      delete next[fieldKey];
      return next;
    });
    if (value === UNMAPPED) {
      setMappings((m) => ({ ...m, [fieldKey]: { mode: "unmapped" } }));
    } else if (value === FIXED) {
      const field = MEDICINE_IMPORT_FIELDS.find((f) => f.key === fieldKey);
      setMappings((m) => ({ ...m, [fieldKey]: { mode: "fixed", value: field?.defaultValue ?? (fieldKey === "gstPercent" ? "5" : "") } }));
    } else {
      setMappings((m) => ({ ...m, [fieldKey]: { mode: "column", header: value } }));
    }
  }

  function handleFixedValueChange(fieldKey: MedicineImportFieldKey, value: string) {
    setMappings((m) => ({ ...m, [fieldKey]: { mode: "fixed", value } }));
  }

  function isFieldMapped(fieldKey: MedicineImportFieldKey): boolean {
    const mapping = mappings[fieldKey];
    if (mapping?.mode === "column") return !!mapping.header;
    if (mapping?.mode === "fixed") return !!mapping.value.trim();
    return false;
  }

  function handleMapNext() {
    if (!isFieldMapped("name")) {
      setMapError("errorImportNameNotMapped");
      return;
    }
    if (isFieldMapped("openingStock") && !isFieldMapped("expiryDate") && !openingStockExpiry) {
      setMapError("errorImportExpiryRequired");
      return;
    }
    setMapError(null);
    setStep("preview");
  }

  const previewRows = useMemo(() => {
    if (!sheet) return [];
    return sheet.rows.slice(0, PREVIEW_ROW_COUNT).map((row) => buildRowInput(row, mappings));
  }, [sheet, mappings]);

  // How many rows will end up at 0% GST under the current mapping (a real nil-rated drug is fine; a whole
  // file of them almost always means a missing GST column), and the rate used when GST isn't a column.
  const gstUnsetCount = useMemo(
    () => (sheet ? sheet.rows.filter((row) => needsGstChoice(buildRowInput(row, mappings))).length : 0),
    [sheet, mappings],
  );
  const zeroGstCount = useMemo(
    () => (sheet ? sheet.rows.filter((row) => buildRowInput(row, mappings).gstPercent === 0).length : 0),
    [sheet, mappings],
  );

  const mappedFields = useMemo(
    () => MEDICINE_IMPORT_FIELDS.filter((f) => mappings[f.key] && mappings[f.key]!.mode !== "unmapped"),
    [mappings],
  );

  const classifiedRows: RowClassification[] = useMemo(() => {
    if (!sheet || step !== "preview") return [];
    const seen = new Set<string>();
    return sheet.rows.map((rawRow, index) => {
      const rowNumber = index + 2; // row 1 is the header
      const input = buildRowInput(rawRow, mappings);
      const nameValue = typeof input.name === "string" ? input.name.trim() : "";
      if (!nameValue) {
        return { rowNumber, status: "invalid", reasonKey: "errorImportMissingName", input };
      }
      if (needsGstChoice(input)) {
        return { rowNumber, status: "invalid", reasonKey: "errorImportGstNeeded", input };
      }
      const parsed = medicineSchema.safeParse(input);
      if (!parsed.success) {
        return { rowNumber, status: "invalid", ...describeRowError(parsed.error, t), input };
      }
      const key = normalizeText(parsed.data.name);
      if (existingNames?.has(key) || seen.has(key)) {
        return { rowNumber, status: "duplicate", name: parsed.data.name, input };
      }
      seen.add(key);
      return { rowNumber, status: "ready", name: parsed.data.name, input };
    });
  }, [sheet, mappings, existingNames, step]);

  const readyRows = classifiedRows.filter((r): r is Extract<RowClassification, { status: "ready" }> => r.status === "ready");
  const duplicateRows = classifiedRows.filter((r): r is Extract<RowClassification, { status: "duplicate" }> => r.status === "duplicate");
  const invalidRows = classifiedRows.filter((r): r is Extract<RowClassification, { status: "invalid" }> => r.status === "invalid");

  const importingStock = isFieldMapped("openingStock");
  const readyRowsWithStock = importingStock ? readyRows.filter((r) => getStockQuantity(r.input) !== null) : [];
  const readyRowsNegativeStock = importingStock
    ? readyRows.filter((r) => {
        const raw = r.input.openingStock;
        const num = raw === undefined || raw === null || raw === "" ? null : Number(raw);
        return num !== null && Number.isFinite(num) && num < 0;
      })
    : [];

  function handleImport() {
    startTransition(async () => {
      const rows: BulkImportRow[] = readyRows.map((r) => ({ rowNumber: r.rowNumber, input: r.input }));
      const res = await bulkImportMedicines(rows, importingStock ? openingStockExpiry : undefined);
      setResult(res);
      setStep("result");
      if (res.imported > 0) {
        invalidateStoreCompaniesCache();
        toast.success(t("importResultImported", { count: res.imported }));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[90vh] w-[95vw] sm:max-w-3xl md:max-w-4xl lg:max-w-5xl p-0 gap-0 overflow-hidden">
        {/* Fixed Header & Step Indicator */}
        <div className="flex flex-col gap-3 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
          <DialogHeader>
            <DialogTitle>{t("importDialogTitle")}</DialogTitle>
            <DialogDescription>
              {step === "upload"
                ? t("importUploadDescription")
                : step === "map"
                  ? t("importMapDescription")
                  : step === "preview"
                    ? t("importSummaryTitle")
                    : null}
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            {(["upload", "map", "preview", "result"] as Step[]).map((s, index) => (
              <div key={s} className="flex items-center gap-2">
                {index > 0 ? <span className="text-border">/</span> : null}
                <span className={s === step ? "text-foreground font-semibold" : undefined}>{t(`importStep_${s}`)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Scrollable Body Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {step === "upload" ? (
            <div className="flex flex-col gap-3">
              <label
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/30 px-6 py-10 text-center transition-colors hover:border-primary/50 hover:bg-muted/50",
                  isDragging && "border-primary bg-primary/5",
                  isParsing && "pointer-events-none opacity-60",
                )}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <Input
                  key={fileInputKey}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  disabled={isParsing}
                  className="sr-only"
                />
                {selectedFileName ? (
                  <FileSpreadsheet className="h-9 w-9 text-primary" />
                ) : (
                  <UploadCloud className="h-9 w-9 text-muted-foreground" />
                )}
                <div className="flex flex-col items-center gap-0.5">
                  <p className="text-sm font-medium text-foreground">
                    {selectedFileName ?? t("importDropzoneText")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {isParsing ? t("importParsing") : t("importSupportedFormats")}
                  </p>
                </div>
              </label>
              {parseError ? (
                <p className="text-sm text-destructive" role="alert">
                  {t(`errorImport${parseError.charAt(0).toUpperCase()}${parseError.slice(1)}`)}
                </p>
              ) : null}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDownloadingSample}
                  onClick={handleDownloadSample}
                >
                  <Download className="h-4 w-4" />
                  {isDownloadingSample ? tCommon("loading") : t("importDownloadSample")}
                </Button>
                <div className="text-[0.6875rem] text-muted-foreground bg-muted/40 border border-border px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                  <span className="font-semibold text-foreground">💡 Supported Expiry Formats:</span>
                  <span>MM/YY (12/27), DD/MM/YYYY (31/12/2027), Dec 2027, or Excel Date Serials</span>
                </div>
              </div>
            </div>
          ) : null}

          {step === "map" && sheet ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
                {MEDICINE_IMPORT_FIELDS.map((field) => {
                  const mapping = mappings[field.key];
                  return (
                    <MappingRow
                      key={field.key}
                      field={field}
                      headers={sheet.headers}
                      sourceValue={sourceValueFor(field.key)}
                      fixedValue={mapping?.mode === "fixed" ? mapping.value : ""}
                      matchScore={matchScores[field.key]}
                      onSourceChange={(v) => handleSourceChange(field.key, v)}
                      onFixedValueChange={(v) => handleFixedValueChange(field.key, v)}
                      t={t}
                    />
                  );
                })}
              </div>

              {gstUnsetCount > 0 ? (
                <div className="rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3 text-xs font-medium text-warning">
                  {t("importGstNote", { count: gstUnsetCount })}
                </div>
              ) : null}
              {zeroGstCount > 0 ? (
                <div className="rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3 text-xs font-medium text-warning">
                  {t("importGstZeroWarning", { count: zeroGstCount })}
                </div>
              ) : null}

              {unmatchedHeaders.length > 0 ? (
                <div className="flex flex-col gap-1.5 rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3">
                  <p className="text-xs font-medium text-warning">
                    {t("importUnrecognizedColumnsTitle", { count: unmatchedHeaders.length })}{" "}
                    {unmatchedHeaders.join(", ")}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("importUnrecognizedColumnsHint")}</p>
                </div>
              ) : null}

              {isFieldMapped("openingStock") ? (
                <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3">
                  <Label htmlFor="openingStockExpiry" className="text-sm font-medium">
                    {isFieldMapped("expiryDate") ? t("importOpeningStockExpiryFallback") : t("importOpeningStockExpiry")}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {isFieldMapped("expiryDate") ? t("importOpeningStockExpiryFallbackHint") : t("importOpeningStockExpiryHint")}
                  </p>
                  <Input
                    id="openingStockExpiry"
                    type="date"
                    value={openingStockExpiry}
                    onChange={(e) => setOpeningStockExpiry(e.target.value)}
                    className="w-full sm:w-56"
                  />
                </div>
              ) : null}

              {mapError ? (
                <p className="text-sm text-destructive" role="alert">
                  {t(mapError)}
                </p>
              ) : null}

              {mappedFields.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <Label className="text-xs text-muted-foreground">
                    {t("importPreviewRows", { count: previewRows.length })}
                  </Label>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {mappedFields.map((f) => (
                            <TableHead key={f.key}>{t(f.key)}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {previewRows.map((row, index) => (
                          <TableRow key={index}>
                            {mappedFields.map((f) => (
                              <TableCell key={f.key} className="whitespace-nowrap text-xs">
                                {row[f.key] === undefined || row[f.key] === "" ? "—" : String(row[f.key])}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{t("importNoPreview")}</p>
              )}
            </div>
          ) : null}

          {step === "preview" ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <SummaryCard label={t("importSummaryReady", { count: readyRows.length })} tone="default" />
                <SummaryCard label={t("importSummaryDuplicate", { count: duplicateRows.length })} tone="warning" />
                <SummaryCard label={t("importSummaryInvalid", { count: invalidRows.length })} tone="destructive" />
              </div>

              {importingStock ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <SummaryCard label={t("importSummaryWithStock", { count: readyRowsWithStock.length })} tone="default" />
                  {readyRowsNegativeStock.length > 0 ? (
                    <SummaryCard label={t("importSummaryNegativeStock", { count: readyRowsNegativeStock.length })} tone="warning" />
                  ) : null}
                </div>
              ) : null}

              {importingStock && !isFieldMapped("sellingPrice") && !isFieldMapped("mrp") && readyRowsWithStock.length > 0 ? (
                <p className="text-xs text-warning" role="alert">
                  {t("importStockNoMrpWarning")}
                </p>
              ) : null}

              {duplicateRows.length + invalidRows.length > 0 ? (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("importRowNumber")}</TableHead>
                        <TableHead>{t("name")}</TableHead>
                        <TableHead>{t("importReasonLabel")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...duplicateRows, ...invalidRows]
                        .sort((a, b) => a.rowNumber - b.rowNumber)
                        .map((row) => (
                          <TableRow key={row.rowNumber}>
                            <TableCell className="text-xs">{row.rowNumber}</TableCell>
                            <TableCell className="text-xs">
                              {row.status === "duplicate" ? row.name : (row.input.name as string | undefined) ?? "—"}
                            </TableCell>
                            <TableCell className="text-xs">
                              {row.status === "duplicate" ? t("importDuplicateReason") : t(row.reasonKey, row.reasonParams)}
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}
            </div>
          ) : null}

          {step === "result" && result ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm">
                {result.imported > 0 ? t("importResultImported", { count: result.imported }) : t("importResultNone")}
              </p>
              {result.stockAdded > 0 ? (
                <p className="text-sm text-muted-foreground">{t("importResultStockAdded", { count: result.stockAdded })}</p>
              ) : null}
              {result.stockFailed.length > 0 ? (
                <p className="text-xs text-destructive">{t("importResultStockFailed", { count: result.stockFailed.length })}</p>
              ) : null}
              {result.skippedDuplicates.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t("importSummaryDuplicate", { count: result.skippedDuplicates.length })}
                </p>
              ) : null}
              {result.skippedInvalid.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t("importSummaryInvalid", { count: result.skippedInvalid.length })}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Fixed Footer Actions */}
        <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-row items-center justify-end gap-2">
          {step === "upload" ? (
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
          ) : null}

          {step === "map" ? (
            <>
              <Button type="button" variant="outline" onClick={resetToUpload}>
                {t("importBack")}
              </Button>
              <Button type="button" onClick={handleMapNext}>
                {t("importNext")}
              </Button>
            </>
          ) : null}

          {step === "preview" ? (
            <>
              <Button type="button" variant="outline" onClick={() => setStep("map")}>
                {t("importBack")}
              </Button>
              <Button type="button" onClick={handleImport} disabled={isPending || readyRows.length === 0} loading={isPending}>
                {isPending ? tCommon("loading") : t("importSubmit", { count: readyRows.length })}
              </Button>
            </>
          ) : null}

          {step === "result" ? (
            <>
              <Button type="button" variant="outline" onClick={resetToUpload}>
                {t("importStartOver")}
              </Button>
              <Button type="button" onClick={() => handleOpenChange(false)}>
                {t("importDone")}
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SummaryCard({ label, tone }: { label: string; tone: "default" | "warning" | "destructive" }) {
  const toneClass = tone === "warning" ? "text-warning" : tone === "destructive" ? "text-destructive" : "text-foreground";
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2">
      <p className={`text-sm font-medium ${toneClass}`}>{label}</p>
    </div>
  );
}

function MappingRow({
  field,
  headers,
  sourceValue,
  fixedValue,
  matchScore,
  onSourceChange,
  onFixedValueChange,
  t,
}: {
  field: MedicineImportFieldSpec;
  headers: string[];
  sourceValue: string;
  fixedValue: string;
  matchScore?: number;
  onSourceChange: (value: string) => void;
  onFixedValueChange: (value: string) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex items-center gap-1.5 sm:w-44 sm:shrink-0">
        <span className="text-sm font-medium">{t(field.key)}</span>
        {field.mustMap ? (
          <Badge variant="secondary" className="text-[0.625rem]">
            {t("importRequiredField")}
          </Badge>
        ) : null}
        {matchScore !== undefined ? (
          matchScore >= MATCH_HIGH_CONFIDENCE_THRESHOLD ? (
            <Badge variant="outline" className="text-[0.625rem] text-success border-success/30" title={t("importFieldMatchExact")}>
              ✓
            </Badge>
          ) : (
            <Badge variant="warning" className="text-[0.625rem]" title={t("importFieldMatchGuess")}>
              ?
            </Badge>
          )
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
        <Select value={sourceValue} onValueChange={(v) => onSourceChange(v ?? UNMAPPED)}>
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue>
              {(value: string | null) => {
                if (!value || value === UNMAPPED) return t("importNotMapped");
                if (value === FIXED) return t("importUseFixedValue");
                return value;
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNMAPPED}>{t("importNotMapped")}</SelectItem>
            {field.key !== "name" ? <SelectItem value={FIXED}>{t("importUseFixedValue")}</SelectItem> : null}
            {headers.length > 0 ? <SelectSeparator /> : null}
            {headers.map((header) => (
              <SelectItem key={header} value={header}>
                {header}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {sourceValue === FIXED ? <FixedValueControl field={field} value={fixedValue} onChange={onFixedValueChange} t={t} /> : null}
      </div>
    </div>
  );
}

function FixedValueControl({
  field,
  value,
  onChange,
  t,
}: {
  field: MedicineImportFieldSpec;
  value: string;
  onChange: (value: string) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  if (field.kind === "gst") {
    return (
      <Select value={value || "5"} onValueChange={(v) => onChange(v ?? "5")}>
        <SelectTrigger className="w-full sm:w-56">
          <SelectValue>{(v: string | null) => (v ? t(`gstOption${v}`) : t("gstPercent"))}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {GST_SLABS.map((slab) => (
            <SelectItem key={slab} value={slab}>
              {t(`gstOption${slab}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (field.kind === "boolean") {
    return (
      <div className="flex items-center gap-2">
        <Switch checked={value === "true"} onCheckedChange={(checked) => onChange(checked ? "true" : "false")} />
      </div>
    );
  }

  return (
    <Input
      type={field.kind === "number" ? "number" : "text"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t("importFixedValuePlaceholder")}
      className="w-full sm:w-40"
    />
  );
}
