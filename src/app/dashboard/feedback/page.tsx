import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { format } from "date-fns";
import { Bug, Lightbulb, HelpCircle, MessageCircle, MessageSquareReply } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getMyStoreFeedback, markFeedbackRepliesSeen, type MyFeedbackRow } from "@/lib/actions/feedback";
import { FeedbackAttachmentLink } from "./attachment-link";
import { SendFeedbackButton } from "./send-feedback-button";

const TYPE_ICON: Record<MyFeedbackRow["type"], React.ElementType> = {
  bug: Bug,
  suggestion: Lightbulb,
  question: HelpCircle,
  other: MessageCircle,
};

export default async function MyFeedbackPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const t = await getTranslations("Feedback");
  // Awaited, not fire-and-forget — an un-awaited call inside a Server
  // Component render isn't guaranteed to finish once the response is sent
  // (no after() wrapping it here), so a fire-and-forget version could
  // silently never mark anything seen. One cheap UPDATE; awaiting it is fine.
  await markFeedbackRepliesSeen();
  const feedback = await getMyStoreFeedback();

  const statusVariant: Record<MyFeedbackRow["status"], "warning" | "default" | "success"> = {
    open: "warning",
    in_progress: "default",
    resolved: "success",
  };
  const statusLabel: Record<MyFeedbackRow["status"], string> = {
    open: t("status_open"),
    in_progress: t("status_in_progress"),
    resolved: t("status_resolved"),
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3.5">
      <h1 className="sr-only">{t("myFeedbackTitle")}</h1>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t("myFeedbackSubtitle")}</p>
        <SendFeedbackButton storeId={profile.store_id} />
      </div>

      {feedback.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <MessageCircle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("myFeedbackEmpty")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {feedback.map((f) => {
            const Icon = TYPE_ICON[f.type];
            return (
              <Card key={f.id}>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 max-w-full">
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <p className="font-medium text-foreground break-words">{f.title}</p>
                    </div>
                    <Badge variant={statusVariant[f.status]} className="shrink-0">{statusLabel[f.status]}</Badge>
                  </div>

                  <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{f.description}</p>

                  {f.attachment_path ? (
                    <div>
                      <FeedbackAttachmentLink feedbackId={f.id} which="attachment" label={t("viewMyAttachment")} />
                    </div>
                  ) : null}

                  {f.store_message ? (
                    <div className="flex flex-col gap-2 rounded-lg border border-success/30 bg-success/10 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-success">
                        <MessageSquareReply className="h-3.5 w-3.5" /> {t("replyFromTeam")}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm text-foreground">{f.store_message}</p>
                      {f.reply_attachment_path ? (
                        <div>
                          <FeedbackAttachmentLink feedbackId={f.id} which="reply_attachment" label={t("viewReplyAttachment")} />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <p className="text-xs text-muted-foreground">
                    {f.profiles?.full_name ?? "—"} · {format(new Date(f.created_at), "dd MMM yyyy, HH:mm")}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
