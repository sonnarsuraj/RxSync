"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Paperclip, Loader2 } from "lucide-react";
import { getFeedbackAttachmentUrl } from "@/lib/actions/feedback";

/**
 * Fetches a signed URL on click rather than on mount for every card — a
 * store's feedback list can be long, and most attachments are never opened,
 * so there's no reason to mint a signed URL for each row up front.
 */
export function FeedbackAttachmentLink({
  feedbackId,
  which,
  label,
}: {
  feedbackId: number;
  which: "attachment" | "reply_attachment";
  label: string;
}) {
  const t = useTranslations("Feedback");
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    try {
      const url = await getFeedbackAttachmentUrl(feedbackId, which);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("errorAttachmentLoad"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}
      {label}
    </button>
  );
}
