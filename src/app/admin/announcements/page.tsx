import { PageIntro } from "@/components/page-intro";
import { createClient } from "@/lib/supabase/server";
import { AnnouncementListClient } from "./announcement-list-client";
import { AddAnnouncementDialog } from "./add-announcement-dialog";

export default async function AnnouncementsPage() {
  const supabase = await createClient();
  const { data: announcementsData } = await supabase
    .from("platform_announcements")
    .select("*")
    .order("created_at", { ascending: false });
  const { data: stores } = await supabase.from("stores").select("id, name").is("closed_at", null).order("name");

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 pb-8">
      <PageIntro
        title="Broadcast Announcements"
        description="Send alerts to all pharmacies, a plan group, or chosen stores — optionally scheduled."
        action={<AddAnnouncementDialog stores={stores ?? []} />}
      />

      <AnnouncementListClient announcements={announcementsData || []} />
    </div>
  );
}
