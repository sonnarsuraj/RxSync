"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MessageSquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedbackDialog } from "@/components/feedback-dialog";

export function SendFeedbackButton({ storeId }: { storeId: number | null }) {
  const t = useTranslations("Feedback");
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" size="sm" onClick={() => setOpen(true)} className="shrink-0 gap-1.5">
        <MessageSquarePlus className="h-4 w-4" />
        {t("dialogTitle")}
      </Button>
      <FeedbackDialog storeId={storeId} open={open} onOpenChange={setOpen} />
    </>
  );
}
