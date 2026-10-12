"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { UploadCloud, ImageIcon, Video, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { createFeedback, type CreateFeedbackInput } from "@/lib/actions/feedback";
import { showErrorToast } from "@/lib/stale-deploy-error";

const MAX_FILE_BYTES = 45 * 1024 * 1024;
const ACCEPTED_TYPES = [
  "image/png", "image/jpeg", "image/webp", "image/gif",
  "video/mp4", "video/webm", "video/quicktime",
];

const FEEDBACK_TYPES = ["bug", "suggestion", "question", "other"] as const;

export function FeedbackDialog({
  storeId,
  open,
  onOpenChange,
}: {
  storeId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Feedback");
  const router = useRouter();
  const [type, setType] = useState<CreateFeedbackInput["type"]>("bug");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPending, startTransition] = useTransition();

  function reset() {
    setType("bug");
    setTitle("");
    setDescription("");
    setFile(null);
    setFileError(null);
  }

  function handleOpenChange(next: boolean) {
    if (!isPending) {
      onOpenChange(next);
      if (!next) reset();
    }
  }

  function validateAndSetFile(f: File) {
    if (!ACCEPTED_TYPES.includes(f.type)) {
      setFileError(t("errorFileType"));
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      setFileError(t("errorFileSize"));
      return;
    }
    setFileError(null);
    setFile(f);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) validateAndSetFile(f);
  }

  function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) validateAndSetFile(f);
  }

  function handleSubmit() {
    if (!storeId) {
      toast.error(t("errorNoStore"));
      return;
    }
    if (!title.trim() || !description.trim()) {
      toast.error(t("errorRequired"));
      return;
    }

    startTransition(async () => {
      try {
        let attachmentPath: string | undefined;
        let attachmentMimeType: string | undefined;

        if (file) {
          const ext = file.name.includes(".") ? file.name.split(".").pop() : "";
          const path = `${storeId}/${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
          const supabase = createClient();
          const { error: uploadError } = await supabase.storage
            .from("feedback-attachments")
            .upload(path, file, { contentType: file.type, upsert: false });
          if (uploadError) throw new Error(uploadError.message);
          attachmentPath = path;
          attachmentMimeType = file.type;
        }

        await createFeedback({
          type,
          title: title.trim(),
          description: description.trim(),
          attachmentPath,
          attachmentMimeType,
        });

        toast.success(t("submitSuccess"), {
          duration: 8000,
          action: {
            label: t("viewMyFeedback"),
            onClick: () => router.push("/dashboard/feedback"),
          },
        });
        handleOpenChange(false);
        reset();
      } catch (e) {
        showErrorToast(e, t("errorSubmitFailed"));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dialogTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="feedbackType">{t("typeLabel")}</Label>
            <Select value={type} onValueChange={(v) => v && setType(v as CreateFeedbackInput["type"])} disabled={isPending}>
              <SelectTrigger id="feedbackType">
                <SelectValue>{(v: string | null) => (v ? t(`type_${v}`) : "")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {FEEDBACK_TYPES.map((v) => (
                  <SelectItem key={v} value={v}>{t(`type_${v}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="feedbackTitle">{t("titleLabel")}</Label>
            <Input
              id="feedbackTitle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("titlePlaceholder")}
              maxLength={200}
              disabled={isPending}
              required
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="feedbackDescription">{t("descriptionLabel")}</Label>
            <Textarea
              id="feedbackDescription"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("descriptionPlaceholder")}
              className="min-h-[6.25rem] break-words resize-none"
              maxLength={5000}
              disabled={isPending}
              required
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>{t("attachmentLabel")}</Label>
            {file ? (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                {file.type.startsWith("video/") ? (
                  <Video className="h-5 w-5 shrink-0 text-primary" />
                ) : (
                  <ImageIcon className="h-5 w-5 shrink-0 text-primary" />
                )}
                <span className="flex-1 truncate text-sm text-foreground">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  disabled={isPending}
                  className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label={t("removeAttachment")}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <label
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/30 px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-muted/50",
                  isDragging && "border-primary bg-primary/5",
                  isPending && "pointer-events-none opacity-60",
                )}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <Input
                  type="file"
                  accept={ACCEPTED_TYPES.join(",")}
                  onChange={handleFileChange}
                  disabled={isPending}
                  className="sr-only"
                />
                <UploadCloud className="h-6 w-6 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">{t("attachmentDropzone")}</p>
              </label>
            )}
            {fileError ? <p className="text-xs text-destructive">{fileError}</p> : null}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={isPending}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={isPending} loading={isPending}>
            {isPending ? t("submitting") : t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
