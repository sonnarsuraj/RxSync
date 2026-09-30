import { PageIntro } from "@/components/page-intro";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { FeedbackListClient } from "./feedback-list-client";

export default async function AdminFeedbackPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("feedback")
    .select("*, stores(name), profiles(full_name, phone)")
    .order("created_at", { ascending: false });

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Feedback & Support"
        description="Bugs, suggestions, and questions submitted by pharmacy teams."
      />

      <Card>
        <CardContent className="p-0">
          <FeedbackListClient feedback={data ?? []} />
        </CardContent>
      </Card>
    </div>
  );
}
