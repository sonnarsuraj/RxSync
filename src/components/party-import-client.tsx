"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckCircle2, ClipboardPaste, Download, FileSpreadsheet, Undo2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import { ImportParseError, parsePastedText, parseSpreadsheetFile, type ParsedSheet } from "@/lib/import/spreadsheet-parser";
import {
  PARTY_IMPORT_FIELDS,
  autoMapColumns,
  buildPartyRows,
  buildSimilarityIndex,
  findSimilarCustomer,
  type ColumnMapping,
  type PartyImportProblem,
  type PartyImportRow,
  type PartyKind,
  type SimilarMatch,
  type SimilarityIndex,
} from "@/lib/import/customer-import-fields";
import { downloadSampleCustomerFile } from "@/lib/import/customer-sample-file";
import { downloadSampleSupplierFile } from "@/lib/import/supplier-sample-file";
import {
  importCustomerChunk,
  loadCustomerIndex,
  undoCustomerImport,
  type ImportChunkInput,
  type ImportRowResult,
} from "@/lib/actions/customer-import";
import { importSupplierChunk, loadSupplierIndex, undoSupplierImport, type SupplierImportChunkInput } from "@/lib/actions/supplier-import";

export type RecentImport = {
  id: string;
  created_at: string;
  source_name: string | null;
  undone_at: string | null;
  created_by_name: string | null;
  created_count: number;
  balance_count: number;
};

type Stage = "upload" | "map" | "review" | "importing" | "done";

const CHUNK_SIZE = 200;
const PREVIEW_ROWS = 8;
const LIST_ROWS_SHOWN = 15;

const CONFIG = {
  customer: { ns: "CustomerImport", backHref: "/dashboard/customers" },
  supplier: { ns: "SupplierImport", backHref: "/dashboard/suppliers" },
} as const;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const mapKey = (kind: PartyKind, headers: string[]) => `rxsync:import-map:${kind}:${headers.join("|")}`;

/** The mapping this person chose last time for a file with these exact headings, if they are all still present. */
function loadSavedMapping(kind: PartyKind, headers: string[]): ColumnMapping | null {
  try {
    const raw = localStorage.getItem(mapKey(kind, headers));
    if (!raw) return null;
    const saved = JSON.parse(raw) as ColumnMapping;
    for (const value of Object.values(saved)) if (value !== null && !headers.includes(value)) return null;
    return saved;
  } catch {
    return null;
  }
}

function saveMapping(kind: PartyKind, headers: string[], mapping: ColumnMapping) {
  try {
    localStorage.setItem(mapKey(kind, headers), JSON.stringify(mapping));
  } catch {
    // private mode / quota: remembering is a convenience, never required
  }
}

export function PartyImportClient({ kind, recentImports }: { kind: PartyKind; recentImports: RecentImport[] }) {
  const config = CONFIG[kind];
  const t = useTranslations(config.ns);
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const fields = PARTY_IMPORT_FIELDS[kind];

  const [stage, setStage] = useState<Stage>("upload");
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [applyToExisting, setApplyToExisting] = useState(true);
  const [fillMissing, setFillMissing] = useState(true);
  const [skipSimilar, setSkipSimilar] = useState(true);
  const [asOf, setAsOf] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkResults, setCheckResults] = useState<ImportRowResult[] | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [finalResults, setFinalResults] = useState<ImportRowResult[]>([]);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [index, setIndex] = useState<SimilarityIndex | null>(null);
  const [undoTarget, setUndoTarget] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [undoneBatches, setUndoneBatches] = useState<Set<string>>(new Set());
  // One id per import (shared by every chunk of it) so the whole import can be undone later.
  const [batchId, setBatchId] = useState("");
  const today = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  const built = useMemo(
    () => (sheet && mapping ? buildPartyRows(sheet.rows, mapping, kind) : { valid: [] as PartyImportRow[], problems: [] as PartyImportProblem[] }),
    [sheet, mapping, kind],
  );

  // Rows that look like someone already in the store under a slightly different spelling (typo, missing surname,
  // saved earlier without a phone). Exact matches are not flagged: the server treats those as "already exists".
  const similar = useMemo(() => {
    const map = new Map<number, SimilarMatch>();
    if (!index) return map;
    for (const row of built.valid) {
      const hit = findSimilarCustomer(row, index);
      if (hit) map.set(row.rowNumber, hit);
    }
    return map;
  }, [built.valid, index]);
  const rowsToSend = useMemo(() => (skipSimilar ? built.valid.filter((r) => !similar.has(r.rowNumber)) : built.valid), [built.valid, similar, skipSimilar]);
  const skippedSimilar = built.valid.length - rowsToSend.length;

  function resetAll() {
    setStage("upload");
    setFileName(null);
    setSheet(null);
    setMapping(null);
    setParseError(null);
    setCheckResults(null);
    setFinalResults([]);
    setFatalError(null);
    setIndex(null);
    setPasteText("");
    setProgress({ done: 0, total: 0 });
    setInputKey((k) => k + 1);
  }

  async function startFrom(parse: () => Promise<ParsedSheet>, name: string) {
    setParseError(null);
    setIsParsing(true);
    try {
      const parsed = await parse();
      setSheet(parsed);
      setMapping(loadSavedMapping(kind, parsed.headers) ?? autoMapColumns(parsed.headers, kind));
      setFileName(name);
      setCheckResults(null);
      setIndex(null);
      setBatchId(crypto.randomUUID());
      setStage("map");
      // Look for people who are probably already in the store. Best effort: if it fails the import still works.
      const loader = kind === "customer" ? loadCustomerIndex : loadSupplierIndex;
      void loader()
        .then((res) => {
          if (!res.error) setIndex(buildSimilarityIndex(res.customers.map(([n, p]) => ({ name: n, phone: p }))));
        })
        .catch(() => {});
    } catch (e) {
      setParseError(e instanceof ImportParseError ? e.code : "unreadableFile");
      setInputKey((k) => k + 1);
    } finally {
      setIsParsing(false);
    }
  }

  const handleFile = (file: File | undefined) => (file ? startFrom(() => parseSpreadsheetFile(file), file.name) : undefined);

  async function runChunks(dryRun: boolean, onProgress: (done: number) => void): Promise<ImportRowResult[] | null> {
    const results: ImportRowResult[] = [];
    let done = 0;
    for (const part of chunk(rowsToSend, CHUNK_SIZE)) {
      const payload = { rows: part, applyToExisting, fillMissing, dryRun, asOf: asOf || null, batchId, sourceName: fileName };
      let res: { error?: string; results: ImportRowResult[] };
      try {
        res = kind === "customer" ? await importCustomerChunk(payload as ImportChunkInput) : await importSupplierChunk(payload as SupplierImportChunkInput);
      } catch {
        res = { error: "network", results: [] };
      }
      if (res.error === "notAllowed") {
        setFatalError("notAllowed");
        return null;
      }
      if (res.error && (dryRun || res.error === "batchFailed")) {
        setFatalError(res.error);
        return null;
      }
      if (res.error) {
        // A failed chunk costs only that chunk: report its rows as failed and carry on with the rest.
        for (const r of part) results.push({ rowNumber: r.rowNumber, outcome: "failed", balance: "none", code: res.error });
      } else {
        results.push(...res.results);
      }
      done += part.length;
      onProgress(done);
    }
    return results;
  }

  async function handleCheck() {
    if (sheet && mapping) saveMapping(kind, sheet.headers, mapping);
    setFatalError(null);
    setChecking(true);
    const results = await runChunks(true, () => {});
    setChecking(false);
    if (!results) return;
    setCheckResults(results);
    setStage("review");
  }

  async function handleImport() {
    setFatalError(null);
    setStage("importing");
    setProgress({ done: 0, total: rowsToSend.length });
    const results = await runChunks(false, (done) => setProgress({ done, total: rowsToSend.length }));
    if (!results) {
      setStage("review");
      return;
    }
    setFinalResults(results);
    setStage("done");
    toast.success(t("doneToast"));
    router.refresh(); // so the "recent imports" list includes this one
  }

  async function handleUndo() {
    if (!undoTarget) return;
    setUndoing(true);
    const id = undoTarget;
    let res;
    try {
      res = kind === "customer" ? await undoCustomerImport(id) : await undoSupplierImport(id);
    } catch {
      res = { error: "undoFailed" } as { error?: string; deleted?: number; kept?: number; reversed?: number };
    }
    setUndoing(false);
    setUndoTarget(null);
    if (res.error) {
      toast.error(t(`error_${res.error}`));
      if (res.error === "alreadyUndone") setUndoneBatches((s) => new Set(s).add(id));
      return;
    }
    setUndoneBatches((s) => new Set(s).add(id));
    toast.success(t("undoDone", { deleted: res.deleted ?? 0, kept: res.kept ?? 0, reversed: res.reversed ?? 0 }));
    router.refresh();
  }

  const nameMapped = !!mapping?.name;
  const count = (list: ImportRowResult[], pred: (r: ImportRowResult) => boolean) => list.filter(pred).length;

  const reviewTotals = useMemo(() => {
    if (!checkResults) return { owed: 0, advance: 0 };
    const byRow = new Map(checkResults.map((r) => [r.rowNumber, r]));
    let owed = 0;
    let advance = 0;
    for (const row of rowsToSend) {
      const res = byRow.get(row.rowNumber);
      if (!res || res.balance !== "set" || row.openingBalance === null) continue;
      if (row.openingBalance > 0) owed += row.openingBalance;
      else advance += -row.openingBalance;
    }
    return { owed, advance };
  }, [checkResults, rowsToSend]);

  function downloadIssues() {
    const nameByRow = new Map(built.valid.map((r) => [r.rowNumber, r.name]));
    const lines = [["Row", "Name", "Issue"]];
    for (const p of built.problems) lines.push([String(p.rowNumber), p.name, t(`problem_${p.code}`)]);
    if (skipSimilar) {
      for (const [rowNumber, match] of similar) lines.push([String(rowNumber), nameByRow.get(rowNumber) ?? "", `${t("problem_possibleDuplicate")}: ${match.name}${match.phone ? ` (${match.phone})` : ""}`]);
    }
    for (const r of finalResults) {
      if (r.outcome === "failed") lines.push([String(r.rowNumber), nameByRow.get(r.rowNumber) ?? "", t("problem_saveFailed")]);
      else if (r.balance === "failed") lines.push([String(r.rowNumber), nameByRow.get(r.rowNumber) ?? "", t("problem_balanceFailed")]);
    }
    const csv = lines.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kind}-import-issues.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const downloadSample = kind === "customer" ? downloadSampleCustomerFile : downloadSampleSupplierFile;

  // The confirmation shown before an undo, for the recent list and the "done" screen alike.
  const undoDialog = (
    <AlertDialog open={undoTarget !== null} onOpenChange={(open) => (open ? undefined : setUndoTarget(null))}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("undoConfirmTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("undoConfirmBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={undoing}>{tCommon("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={undoing} loading={undoing} onClick={() => void handleUndo()}>
            {t("undoConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  // ---------------------------------------------------------------- upload
  if (stage === "upload") {
    const visibleRecent = recentImports;
    return (
      <div className="flex flex-col gap-4">
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:hidden">{t("desktopHint")}</p>
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6">
            <label
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/30 px-6 py-12 text-center transition-colors hover:border-primary/50 hover:bg-muted/50",
                isDragging && "border-primary bg-primary/5",
                isParsing && "pointer-events-none opacity-60",
              )}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <Input
                key={inputKey}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="sr-only"
                disabled={isParsing}
                onChange={(e) => void handleFile(e.target.files?.[0])}
              />
              <UploadCloud className="h-10 w-10 text-muted-foreground" />
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-medium">{t("dropzone")}</p>
                <p className="text-xs text-muted-foreground">{isParsing ? t("parsing") : t("supportedFormats")}</p>
              </div>
            </label>
            {parseError ? (
              <p className="text-sm text-destructive" role="alert">
                {t(`error_${parseError}`)}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => void downloadSample()}>
                <Download className="h-4 w-4" />
                {t("downloadSample")}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setPasteOpen((o) => !o)} aria-expanded={pasteOpen}>
                <ClipboardPaste className="h-4 w-4" />
                {t("pasteToggle")}
              </Button>
              <span className="text-xs text-muted-foreground">{t("sampleHint")}</span>
            </div>
            {pasteOpen ? (
              <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3">
                <Label htmlFor="paste-box" className="text-xs font-bold">
                  {t("pasteLabel")}
                </Label>
                <textarea
                  id="paste-box"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={6}
                  placeholder={t("pastePlaceholder")}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                />
                <div className="flex justify-end">
                  <Button type="button" size="sm" disabled={pasteText.trim() === "" || isParsing} onClick={() => void startFrom(() => parsePastedText(pasteText), t("pastedName"))}>
                    {t("pasteUse")}
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("howItWorksTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p>{t("ruleName")}</p>
            <p>{t("ruleBalance")}</p>
            <p>{t("ruleAdvance")}</p>
            <p>{t("rulePhone")}</p>
            <p>{t("ruleExisting")}</p>
          </CardContent>
        </Card>

        {visibleRecent.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("recentTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col divide-y divide-border">
              {visibleRecent.map((r) => {
                const undone = !!r.undone_at || undoneBatches.has(r.id);
                return (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{r.source_name || t("pastedName")}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(r.created_at)}
                        {r.created_by_name ? ` · ${r.created_by_name}` : ""} · {t("recentCounts", { created: r.created_count, balances: r.balance_count })}
                      </p>
                    </div>
                    {undone ? (
                      <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">{t("undoneBadge")}</span>
                    ) : (
                      <Button type="button" variant="outline" size="sm" onClick={() => setUndoTarget(r.id)}>
                        <Undo2 className="h-3.5 w-3.5" />
                        {t("undoButton")}
                      </Button>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}
        {undoDialog}
      </div>
    );
  }

  // ------------------------------------------------------------------- map
  if (stage === "map" && sheet && mapping) {
    return (
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              <span className="truncate">{fileName}</span>
            </CardTitle>
            <Button type="button" variant="ghost" size="sm" onClick={resetAll}>
              {t("chooseAnother")}
            </Button>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t("rowsFound", { count: sheet.rows.length })}</p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {fields.map((field) => (
                <div key={field} className="flex flex-col gap-1.5">
                  <Label htmlFor={`map-${field}`} className="text-xs font-bold">
                    {t(`field_${field}`)}
                    {field === "name" ? " *" : ""}
                  </Label>
                  <select
                    id={`map-${field}`}
                    value={mapping[field] ?? ""}
                    onChange={(e) => {
                      const value = e.target.value || null;
                      setMapping((m) => (m ? ({ ...m, [field]: value } as ColumnMapping) : m));
                      setCheckResults(null);
                    }}
                    className="flex h-9 w-full rounded-xl border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="">{t("notInFile")}</option>
                    {sheet.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  {field === "oppositeColumn" ? <span className="text-[0.6875rem] text-muted-foreground">{t("oppositeHint")}</span> : null}
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={applyToExisting}
                  onChange={(e) => {
                    setApplyToExisting(e.target.checked);
                    setCheckResults(null);
                  }}
                  className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                />
                <span>
                  <span className="font-medium">{t("updateExisting")}</span>
                  <span className="block text-xs text-muted-foreground">{t("updateExistingHint")}</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={fillMissing}
                  onChange={(e) => {
                    setFillMissing(e.target.checked);
                    setCheckResults(null);
                  }}
                  className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                />
                <span>
                  <span className="font-medium">{t("fillMissing")}</span>
                  <span className="block text-xs text-muted-foreground">{t("fillMissingHint")}</span>
                </span>
              </label>
              <div className="flex flex-col gap-1.5 sm:max-w-xs">
                <Label htmlFor="import-as-of" className="text-xs font-bold">
                  {t("asOfLabel")}
                </Label>
                <Input id="import-as-of" type="date" max={today} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
                <span className="text-xs text-muted-foreground">{t("asOfHint")}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {!nameMapped ? (
          <p className="text-sm text-destructive" role="alert">
            {t("nameRequired")}
          </p>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("readySummary", { valid: built.valid.length, problems: built.problems.length })}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {built.valid.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("field_name")}</TableHead>
                        <TableHead>{t("field_phone")}</TableHead>
                        <TableHead>{kind === "customer" ? t("field_creditLimit") : t("field_gstNo")}</TableHead>
                        <TableHead className="text-right">{t("field_openingBalance")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {built.valid.slice(0, PREVIEW_ROWS).map((r) => (
                        <TableRow key={r.rowNumber}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell>{r.phone ?? "—"}</TableCell>
                          <TableCell>{kind === "customer" ? (r.creditLimit === null ? "—" : formatCurrency(r.creditLimit)) : (r.gstNo ?? "—")}</TableCell>
                          <TableCell className="text-right">
                            {r.openingBalance === null ? (
                              "—"
                            ) : r.openingBalance > 0 ? (
                              <span className="text-warning">{formatCurrency(r.openingBalance)}</span>
                            ) : (
                              <span className="text-success">
                                {formatCurrency(-r.openingBalance)} {t("advanceTag")}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}

              {similar.size > 0 ? (
                <div className="flex flex-col gap-2 rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-50 dark:bg-amber-400/10 p-3">
                  <p className="text-sm font-medium">{t("dupTitle", { count: similar.size })}</p>
                  <p className="text-xs text-muted-foreground">{t("dupHint")}</p>
                  <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                    {[...similar.entries()].slice(0, LIST_ROWS_SHOWN).map(([rowNumber, match]) => {
                      const row = built.valid.find((r) => r.rowNumber === rowNumber);
                      return (
                        <li key={rowNumber}>
                          {t("dupLine", { row: rowNumber, name: row?.name ?? "—", existing: `${match.name}${match.phone ? ` (${match.phone})` : ""}` })}
                        </li>
                      );
                    })}
                    {similar.size > LIST_ROWS_SHOWN ? <li>{t("moreProblems", { count: similar.size - LIST_ROWS_SHOWN })}</li> : null}
                  </ul>
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      checked={skipSimilar}
                      onChange={(e) => {
                        setSkipSimilar(e.target.checked);
                        setCheckResults(null);
                      }}
                      className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                    />
                    <span className="font-medium">{t("dupSkip", { count: similar.size })}</span>
                  </label>
                </div>
              ) : null}

              {built.problems.length > 0 ? (
                <div className="flex flex-col gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-sm font-medium text-destructive">{t("problemsTitle")}</p>
                  <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                    {built.problems.slice(0, LIST_ROWS_SHOWN).map((p) => (
                      <li key={`${p.rowNumber}-${p.code}`}>{t("problemLine", { row: p.rowNumber, name: p.name || "—", issue: t(`problem_${p.code}`) })}</li>
                    ))}
                    {built.problems.length > LIST_ROWS_SHOWN ? <li>{t("moreProblems", { count: built.problems.length - LIST_ROWS_SHOWN })}</li> : null}
                  </ul>
                  <p className="text-xs text-muted-foreground">{t("problemsSkipped")}</p>
                </div>
              ) : null}

              {fatalError ? (
                <p className="text-sm text-destructive" role="alert">
                  {t(`error_${fatalError}`)}
                </p>
              ) : null}

              <div className="flex justify-end">
                <Button type="button" disabled={rowsToSend.length === 0 || checking} loading={checking} onClick={() => void handleCheck()}>
                  {checking ? tCommon("loading") : t("checkButton")}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- review
  if (stage === "review" && checkResults) {
    const newCount = count(checkResults, (r) => r.outcome === "created");
    const existingCount = count(checkResults, (r) => r.outcome === "existing");
    const existingUpdated = count(checkResults, (r) => r.outcome === "existing" && r.balance === "set");
    const filledCount = count(checkResults, (r) => r.outcome === "existing" && !!r.filled);
    const invalidServer = count(checkResults, (r) => r.outcome === "invalid");
    const actions = newCount + existingUpdated + filledCount;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("reviewTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t("statNew")} value={newCount} />
            <Stat
              label={t("statExisting")}
              value={existingCount}
              hint={applyToExisting ? t("statExistingUpdated", { count: existingUpdated }) : t("statExistingLeft")}
            />
            <Stat label={t("statOwed")} value={formatCurrency(reviewTotals.owed)} tone="warning" />
            <Stat label={t("statAdvance")} value={formatCurrency(reviewTotals.advance)} tone="success" />
          </div>
          {filledCount > 0 ? <p className="text-sm text-muted-foreground">{t("reviewFilled", { count: filledCount })}</p> : null}
          {built.problems.length + invalidServer + skippedSimilar > 0 ? (
            <p className="text-sm text-muted-foreground">{t("reviewSkipped", { count: built.problems.length + invalidServer + skippedSimilar })}</p>
          ) : null}
          <p className="text-sm text-muted-foreground">{t("reviewSafe")}</p>
          {fatalError ? (
            <p className="text-sm text-destructive" role="alert">
              {t(`error_${fatalError}`)}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setStage("map")}>
              {t("backToMapping")}
            </Button>
            <Button type="button" disabled={actions === 0} onClick={() => void handleImport()}>
              {t("importButton", { count: newCount + existingUpdated })}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ------------------------------------------------------------- importing
  if (stage === "importing") {
    const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <Card>
        <CardContent className="flex flex-col gap-4 py-8">
          <p className="text-sm font-medium">{t("importing", { done: progress.done, total: progress.total })}</p>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">{t("keepOpen")}</p>
        </CardContent>
      </Card>
    );
  }

  // ------------------------------------------------------------------ done
  const created = count(finalResults, (r) => r.outcome === "created");
  const balancesSet = count(finalResults, (r) => r.balance === "set");
  const unchanged = count(finalResults, (r) => r.balance === "unchanged");
  const existing = count(finalResults, (r) => r.outcome === "existing");
  const filled = count(finalResults, (r) => !!r.filled);
  const failed = count(finalResults, (r) => r.outcome === "failed" || r.balance === "failed");
  const issueCount = built.problems.length + failed + skippedSimilar;
  const thisUndone = undoneBatches.has(batchId);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CheckCircle2 className="h-5 w-5 text-success" />
          {t("doneTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label={t("doneCreated")} value={created} />
          <Stat label={t("doneBalances")} value={balancesSet} />
          <Stat label={t("doneExisting")} value={existing} hint={[unchanged > 0 ? t("doneUnchanged", { count: unchanged }) : null, filled > 0 ? t("doneFilled", { count: filled }) : null].filter(Boolean).join(" · ") || undefined} />
          <Stat label={t("doneIssues")} value={issueCount} tone={issueCount > 0 ? "warning" : undefined} />
        </div>
        {failed > 0 ? <p className="text-sm text-destructive">{t("doneFailedHint")}</p> : null}
        {created + balancesSet > 0 ? <p className="text-xs text-muted-foreground">{t("undoHint")}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {created + balancesSet > 0 && !thisUndone ? (
            <Button type="button" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setUndoTarget(batchId)}>
              <Undo2 className="h-4 w-4" />
              {t("undoThisImport")}
            </Button>
          ) : null}
          {thisUndone ? <span className="self-center text-sm text-muted-foreground">{t("undoneBadge")}</span> : null}
          {issueCount > 0 ? (
            <Button type="button" variant="outline" onClick={downloadIssues}>
              <Download className="h-4 w-4" />
              {t("downloadIssues")}
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={resetAll}>
            {t("importAnother")}
          </Button>
          <Button render={<Link href={config.backHref} />} nativeButton={false}>
            {t("viewList")}
          </Button>
        </div>
        {undoDialog}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "warning" | "success" }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-xl font-bold", tone === "warning" && "text-warning", tone === "success" && "text-success")}>{value}</p>
      {hint ? <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
