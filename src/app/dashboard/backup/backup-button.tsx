"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BackupButton() {
  const t = useTranslations("Backup");
  const [busy, setBusy] = useState(false);

  // A fetch + blob (rather than a plain link) so a failure shows a message instead of a broken download page.
  async function download() {
    setBusy(true);
    try {
      const res = await fetch("/dashboard/backup/export", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const disposition = res.headers.get("content-disposition") ?? "";
      const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? "rxsync-backup.xlsx";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" onClick={download} disabled={busy} className="h-10 whitespace-nowrap">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
      {busy ? t("downloading") : t("download")}
    </Button>
  );
}
