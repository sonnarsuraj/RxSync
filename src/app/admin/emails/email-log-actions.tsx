"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { previewEmail, resendEmail } from "@/lib/actions/admin-emails";

export function EmailLogActions({ logId, canPreview, ok }: { logId: number; canPreview: boolean; ok: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [pending, start] = useTransition();

  if (!canPreview) return <span className="text-xs text-muted-foreground">—</span>;

  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7"
        title="Preview"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await previewEmail(logId);
            if (r.error || !r.html) {
              toast.error(r.error ?? "Preview unavailable");
              return;
            }
            setHtml(r.html);
            setSubject(r.subject ?? "");
            setOpen(true);
          })
        }
      >
        <Eye className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={ok ? "h-7 w-7" : "h-7 w-7 text-destructive"}
        title={ok ? "Send again" : "Retry sending"}
        disabled={pending}
        onClick={() => {
          if (!window.confirm(ok ? "Send this email again to the same recipients?" : "Retry sending this email?")) return;
          start(async () => {
            const r = await resendEmail(logId);
            if (r.error) toast.error(r.error);
            else toast.success(r.message ?? "Sent");
            router.refresh();
          });
        }}
      >
        <RotateCw className="h-3.5 w-3.5" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[90vh] w-[95vw] flex-col gap-0 p-0 sm:max-w-3xl">
          <DialogHeader className="shrink-0 border-b bg-card px-5 py-4">
            <DialogTitle className="pr-8 text-sm leading-snug">{subject}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-hidden bg-muted/30">
            {html ? <iframe title="Email preview" srcDoc={html} sandbox="" className="h-full w-full border-0" /> : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
