import { PageIntro } from "@/components/page-intro";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { Megaphone, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnnouncementListClient } from "./announcement-list-client";
import { AddAnnouncementDialog } from "./add-announcement-dialog";

export default async function AnnouncementsPage() {
  const supabase = await createClient();
  const { data: announcementsData } = await supabase
    .from("platform_announcements")
    .select("*")
    .order("created_at", { ascending: false });

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Broadcast Announcements"
        description="Send global alerts to all pharmacies on your platform."
        action={<AddAnnouncementDialog />}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Megaphone className="h-4 w-4 text-primary" />
            Announcement History
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <AnnouncementListClient announcements={announcementsData || []} />
        </CardContent>
      </Card>
    </div>
  );
}
