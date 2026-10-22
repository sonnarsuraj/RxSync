"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toCsv } from "@/lib/stock-insights";

/** Client island: builds the CSV in the browser from rows the server already computed. Nothing is sent anywhere. */
export function CsvButton({
  filename,
  header,
  rows,
  label,
}: {
  filename: string;
  header: string[];
  rows: (string | number | null)[][];
  label: string;
}) {
  function download() {
    const blob = new Blob(["\uFEFF" + toCsv(header, rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <Button type="button" variant="outline" className="whitespace-nowrap" onClick={download} disabled={rows.length === 0}>
      <Download className="size-4" /> {label}
    </Button>
  );
}
