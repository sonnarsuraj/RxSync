"use client";

import { useEffect, useState, useTransition } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Bug, Lightbulb, HelpCircle, MessageCircle, Paperclip, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { updateFeedback, getFeedbackAttachmentUrl } from "@/lib/actions/feedback";

type FeedbackRow = {
  id: number;
  type: "bug" | "suggestion" | "question" | "other";
  title: string;
  description: string;
  attachment_path: string | null;
  attachment_mime_type: string | null;
  status: "open" | "in_progress" | "resolved";
  admin_notes: string | null;
  store_message: string | null;
  created_at: string;
  stores: { name: string } | null;
  profiles: { full_name: string } | null;
};

const TYPE_ICON: Record<FeedbackRow["type"], React.ElementType> = {
  bug: Bug,
  suggestion: Lightbulb,
  question: HelpCircle,
  other: MessageCircle,
};

const STATUS_VARIANT: Record<FeedbackRow["status"], "warning" | "default" | "success"> = {
  open: "warning",
  in_progress: "default",
  resolved: "success",
};

const STATUS_LABEL: Record<FeedbackRow["status"], string> = {
  open: "Open",
  in_progress: "In Progress",
  resolved: "Resolved",
};

export function FeedbackListClient({ feedback }: { feedback: FeedbackRow[] }) {
  const [filter, setFilter] = useState<"all" | FeedbackRow["status"]>("all");
  const [selected, setSelected] = useState<FeedbackRow | null>(null);

  const visible = filter === "all" ? feedback : feedback.filter((f) => f.status === filter);
  const counts = {
    all: feedback.length,
    open: feedback.filter((f) => f.status === "open").length,
    in_progress: feedback.filter((f) => f.status === "in_progress").length,
    resolved: feedback.filter((f) => f.status === "resolved").length,
  };

  if (feedback.length === 0) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        No feedback yet. Anything submitted from a store&apos;s profile menu will show up here.
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="border-b border-border p-3">
        <Tabs value={filter} onValueChange={(v) => v && setFilter(v as typeof filter)}>
          <TabsList>
            <TabsTrigger value="all">All ({counts.all})</TabsTrigger>
            <TabsTrigger value="open">Open ({counts.open})</TabsTrigger>
            <TabsTrigger value="in_progress">In Progress ({counts.in_progress})</TabsTrigger>
            <TabsTrigger value="resolved">Resolved ({counts.resolved})</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {visible.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">No feedback in this filter.</div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Status</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Store</TableHead>
              <TableHead>Submitted by</TableHead>
              <TableHead className="pr-4">Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((f) => {
              const Icon = TYPE_ICON[f.type];
              return (
                <TableRow key={f.id} className="cursor-pointer" onClick={() => setSelected(f)}>
                  <TableCell className="pl-4">
                    <Badge variant={STATUS_VARIANT[f.status]}>{STATUS_LABEL[f.status]}</Badge>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5 capitalize text-muted-foreground">
                      <Icon className="h-3.5 w-3.5" /> {f.type}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                      {f.title}
                      {f.attachment_path ? <Paperclip className="h-3.5 w-3.5 text-muted-foreground" /> : null}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{f.stores?.name ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{f.profiles?.full_name ?? "—"}</TableCell>
                  <TableCell className="pr-4 text-muted-foreground">
                    {format(new Date(f.created_at), "dd/MM/yy")}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          {selected && (
            <FeedbackDetail
              key={selected.id}
              feedback={selected}
              onSaved={() => setSelected(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function FeedbackDetail({ feedback, onSaved }: { feedback: FeedbackRow; onSaved: () => void }) {
  // Freshly mounted per `feedback.id` (via the `key` prop above), so these
  // initialize correctly for whichever row was clicked without needing an
  // effect to re-sync them on every selection change.
  const [status, setStatus] = useState<FeedbackRow["status"]>(feedback.status);
  const [notes, setNotes] = useState(feedback.admin_notes ?? "");
  const [storeMessage, setStoreMessage] = useState(feedback.store_message ?? "");
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentLoading, setAttachmentLoading] = useState(!!feedback.attachment_path);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!feedback.attachment_path) return;
    let cancelled = false;
    getFeedbackAttachmentUrl(feedback.attachment_path)
      .then((url) => {
        if (!cancelled) setAttachmentUrl(url);
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not load the attachment.");
      })
      .finally(() => {
        if (!cancelled) setAttachmentLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [feedback.attachment_path]);

  function handleSave() {
    startTransition(async () => {
      try {
        await updateFeedback(feedback.id, status, notes, storeMessage);
        toast.success("Feedback updated.");
        onSaved();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not update feedback.");
      }
    });
  }

  return (
    <>
      <SheetHeader className="mb-4">
        <SheetTitle className="flex items-center gap-2 text-lg">{feedback.title}</SheetTitle>
        <SheetDescription>
          {feedback.stores?.name ?? "—"} · {feedback.profiles?.full_name ?? "—"} ·{" "}
          {format(new Date(feedback.created_at), "dd MMM yyyy, HH:mm")}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-5 px-4 pb-4">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="capitalize">{feedback.type}</Badge>
          <Badge variant={STATUS_VARIANT[feedback.status]}>{STATUS_LABEL[feedback.status]}</Badge>
        </div>

        <p className="whitespace-pre-wrap break-words text-sm text-foreground">{feedback.description}</p>

        {feedback.attachment_path ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Attachment</p>
            {attachmentLoading ? (
              <p className="text-sm text-muted-foreground">Loading attachment…</p>
            ) : attachmentUrl ? (
              <div className="flex flex-col gap-2">
                {feedback.attachment_mime_type?.startsWith("video/") ? (
                  <video src={attachmentUrl} controls className="max-h-64 w-full rounded-lg border border-border" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- dynamic signed URL for a private-bucket admin-only preview, not worth next/image's remote-optimization setup here
                  <img src={attachmentUrl} alt="Feedback attachment" className="max-h-64 w-full rounded-lg border border-border object-contain" />
                )}
                <a
                  href={attachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-fit items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  Open full size <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ) : (
              <p className="text-sm text-destructive">Could not load attachment.</p>
            )}
          </div>
        ) : null}

        <Separator />

        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Status</p>
          <Select value={status} onValueChange={(v) => v && setStatus(v as FeedbackRow["status"])}>
            <SelectTrigger>
              <SelectValue>{(v: string | null) => (v ? STATUS_LABEL[v as FeedbackRow["status"]] : "")}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="resolved">Resolved</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Message to store
            <Badge variant="success" className="normal-case">Visible to store</Badge>
          </p>
          <Textarea
            value={storeMessage}
            onChange={(e) => setStoreMessage(e.target.value)}
            placeholder="A reply the submitting store's team will see on their Feedback page — e.g. what you fixed, or a question back to them."
            className="min-h-[70px]"
          />
        </div>

        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Internal notes
            <Badge variant="outline" className="normal-case">Private — admin only</Badge>
          </p>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes for the team — not visible to the store."
            className="min-h-[70px]"
          />
        </div>

        <Button onClick={handleSave} disabled={isPending}>
          {isPending ? "Saving..." : "Save"}
        </Button>
      </div>
    </>
  );
}
