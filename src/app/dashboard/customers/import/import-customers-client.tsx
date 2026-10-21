"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckCircle2, Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatCurrency } from "@/lib/utils";
import { ImportParseError, parseSpreadsheetFile, type ParsedSheet } from "@/lib/import/spreadsheet-parser";
import {
  CUSTOMER_IMPORT_FIELDS,
  autoMapColumns,
  buildCustomerRows,
  type ColumnMapping,
  type CustomerImportProblem,
  type CustomerImportRow,
} from "@/lib/import/customer-import-fields";
import { downloadSampleCustomerFile } from "@/lib/import/customer-sample-file";
import { importCustomerChunk, type ImportRowResult } from "@/lib/actions/customer-import";

type Stage = "upload" | "map" | "review" | "importing" | "done";

const CHUNK_SIZE = 200;
const PREVIEW_ROWS = 8;
const PROBLEM_ROWS_SHOWN = 15;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function ImportCustomersClient() {
  const t = useTranslations("CustomerImport");
  const tCommon = useTranslations("Common");

  const [stage, setStage] = useState<Stage>("upload");
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [applyToExisting, setApplyToExisting] = useState(true);
  const [asOf, setAsOf] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [checking, setChecking] = useState(false);
  const [checkResults, setCheckResults] = useState<ImportRowResult[] | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [finalResults, setFinalResults] = useState<ImportRowResult[]>([]);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const today = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  const built = useMemo(
    () => (sheet && mapping ? buildCustomerRows(sheet.rows, mapping) : { valid: [] as CustomerImportRow[], problems: [] as CustomerImportProblem[] }),
    [sheet, mapping],
  );

  // Closing the tab halfway through is survivable (re-running the file is safe), but warn anyway.
  useEffect(() => {
    if (stage !== "importing") return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stage]);

  function resetAll() {
    setStage("upload");
    setFileName(null);
    setSheet(null);
    setMapping(null);
    setParseError(null);
    setCheckResults(null);
    setFinalResults([]);
    setFatalError(null);
    setProgress({ done: 0, total: 0 });
    setInputKey((k) => k + 1);
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setParseError(null);
    setIsParsing(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setSheet(parsed);
      setMapping(autoMapColumns(parsed.headers));
      setFileName(file.name);
      setCheckResults(null);
      setStage("map");
    } catch (e) {
      setParseError(e instanceof ImportParseError ? e.code : "unreadableFile");
      setInputKey((k) => k + 1);
    } finally {
      setIsParsing(false);
    }
  }

  async function runChunks(dryRun: boolean, onProgress: (done: number) => void): Promise<ImportRowResult[] | null> {
    const results: ImportRowResult[] = [];
    let done = 0;
    for (const part of chunk(built.valid, CHUNK_SIZE)) {
      let res;
      try {
        res = await importCustomerChunk({ rows: part, applyToExisting, dryRun, asOf: asOf || null });
      } catch {
        res = { error: "network", results: [] as ImportRowResult[] };
      }
      if (res.error === "notAllowed") {
        setFatalError("notAllowed");
        return null;
      }
      if (res.error && dryRun) {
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
    setProgress({ done: 0, total: built.valid.length });
    const results = await runChunks(false, (done) => setProgress({ done, total: built.valid.length }));
    if (!results) {
      setStage("review");
      return;
    }
    setFinalResults(results);
    setStage("done");
    toast.success(t("doneToast"));
  }

  const nameMapped = !!mapping?.name;
  const count = (list: ImportRowResult[], pred: (r: ImportRowResult) => boolean) => list.filter(pred).length;

  // Money that will be carried over, from the file's own rows (existing customers only when "update existing" is on).
  const reviewTotals = useMemo(() => {
    if (!checkResults) return { owed: 0, advance: 0 };
    const byRow = new Map(checkResults.map((r) => [r.rowNumber, r]));
    let owed = 0;
    let advance = 0;
    for (const row of built.valid) {
      const res = byRow.get(row.rowNumber);
      if (!res || res.balance !== "set" || row.openingBalance === null) continue;
      if (row.openingBalance > 0) owed += row.openingBalance;
      else advance += -row.openingBalance;
    }
    return { owed, advance };
  }, [checkResults, built.valid]);

  function downloadIssues() {
    const nameByRow = new Map(built.valid.map((r) => [r.rowNumber, r.name]));
    const lines = [["Row", "Name", "Issue"]];
    for (const p of built.problems) lines.push([String(p.rowNumber), p.name, t(`problem_${p.code}`)]);
    for (const r of finalResults) {
      if (r.outcome === "failed") lines.push([String(r.rowNumber), nameByRow.get(r.rowNumber) ?? "", t("problem_saveFailed")]);
      else if (r.balance === "failed") lines.push([String(r.rowNumber), nameByRow.get(r.rowNumber) ?? "", t("problem_balanceFailed")]);
    }
    const csv = lines.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "customer-import-issues.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------- upload
  if (stage === "upload") {
    return (
      <div className="flex flex-col gap-4">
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
              <Button type="button" variant="outline" size="sm" onClick={() => void downloadSampleCustomerFile()}>
                <Download className="h-4 w-4" />
                {t("downloadSample")}
              </Button>
              <span className="text-xs text-muted-foreground">{t("sampleHint")}</span>
            </div>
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
              {CUSTOMER_IMPORT_FIELDS.map((field) => (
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
              <div className="flex flex-col gap-1.5 sm:max-w-xs">
                <Label htmlFor="import-as-of" className="text-xs font-bold">
                  {t("asOfLabel")}
                </Label>
                <Input
                  id="import-as-of"
                  type="date"
                  max={today}
                  value={asOf}
                  onChange={(e) => setAsOf(e.target.value)}
                />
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
              <CardTitle className="text-base">
                {t("readySummary", { valid: built.valid.length, problems: built.problems.length })}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {built.valid.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("field_name")}</TableHead>
                        <TableHead>{t("field_phone")}</TableHead>
                        <TableHead className="text-right">{t("field_openingBalance")}</TableHead>
                        <TableHead className="text-right">{t("field_creditLimit")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {built.valid.slice(0, PREVIEW_ROWS).map((r) => (
                        <TableRow key={r.rowNumber}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell>{r.phone ?? "—"}</TableCell>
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
                          <TableCell className="text-right">{r.creditLimit === null ? "—" : formatCurrency(r.creditLimit)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}

              {built.problems.length > 0 ? (
                <div className="flex flex-col gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-sm font-medium text-destructive">{t("problemsTitle")}</p>
                  <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                    {built.problems.slice(0, PROBLEM_ROWS_SHOWN).map((p) => (
                      <li key={`${p.rowNumber}-${p.code}`}>
                        {t("problemLine", { row: p.rowNumber, name: p.name || "—", issue: t(`problem_${p.code}`) })}
                      </li>
                    ))}
                    {built.problems.length > PROBLEM_ROWS_SHOWN ? (
                      <li>{t("moreProblems", { count: built.problems.length - PROBLEM_ROWS_SHOWN })}</li>
                    ) : null}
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
                <Button type="button" disabled={built.valid.length === 0 || checking} loading={checking} onClick={() => void handleCheck()}>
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
    const invalidServer = count(checkResults, (r) => r.outcome === "invalid");
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("reviewTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t("statNew")} value={newCount} />
            <Stat label={t("statExisting")} value={existingCount} hint={applyToExisting ? t("statExistingUpdated", { count: existingUpdated }) : t("statExistingLeft")} />
            <Stat label={t("statOwed")} value={formatCurrency(reviewTotals.owed)} tone="warning" />
            <Stat label={t("statAdvance")} value={formatCurrency(reviewTotals.advance)} tone="success" />
          </div>
          {built.problems.length + invalidServer > 0 ? (
            <p className="text-sm text-muted-foreground">{t("reviewSkipped", { count: built.problems.length + invalidServer })}</p>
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
            <Button type="button" disabled={newCount + existingUpdated === 0} onClick={() => void handleImport()}>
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
  const failed = count(finalResults, (r) => r.outcome === "failed" || r.balance === "failed");
  const issueCount = built.problems.length + failed;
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
          <Stat label={t("doneExisting")} value={existing} hint={unchanged > 0 ? t("doneUnchanged", { count: unchanged }) : undefined} />
          <Stat label={t("doneIssues")} value={issueCount} tone={issueCount > 0 ? "warning" : undefined} />
        </div>
        {failed > 0 ? <p className="text-sm text-destructive">{t("doneFailedHint")}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {issueCount > 0 ? (
            <Button type="button" variant="outline" onClick={downloadIssues}>
              <Download className="h-4 w-4" />
              {t("downloadIssues")}
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={resetAll}>
            {t("importAnother")}
          </Button>
          <Button render={<Link href="/dashboard/customers" />} nativeButton={false}>
            {t("viewCustomers")}
          </Button>
        </div>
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

