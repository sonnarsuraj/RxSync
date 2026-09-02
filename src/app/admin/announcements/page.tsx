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

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 pb-8">
      <PageIntro
        title="Broadcast Announcements"
        description="Send global alerts to all pharmacies on your platform."
        action={<AddAnnouncementDialog />}
      />

      <AnnouncementListClient announcements={announcementsData || []} />
    </div>
  );
}
