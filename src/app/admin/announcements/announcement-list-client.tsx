"use client";

import { useTransition } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toggleAnnouncement } from "@/lib/actions/announcements";

export function AnnouncementListClient({ announcements }: { announcements: any[] }) {
  const [isPending, startTransition] = useTransition();

  if (announcements.length === 0) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        No announcements yet. Create one to broadcast to all stores.
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Status</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Title & Message</TableHead>
          <TableHead>Date</TableHead>
          <TableHead className="text-right pr-4">Active</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {announcements.map((a) => (
          <TableRow key={a.id}>
            <TableCell className="pl-4">
              <Badge variant={a.is_active ? "default" : "secondary"}>
                {a.is_active ? "Live" : "Inactive"}
              </Badge>
            </TableCell>
            <TableCell>
              <span className="capitalize text-muted-foreground">{a.type}</span>
            </TableCell>
            <TableCell>
              <p className="font-medium text-foreground">{a.title}</p>
              <p className="text-sm text-muted-foreground line-clamp-1">{a.message}</p>
            </TableCell>
            <TableCell className="text-muted-foreground">
              {format(new Date(a.created_at), "dd/MM/yy")}
            </TableCell>
            <TableCell className="text-right pr-4">
              <Switch
                checked={a.is_active}
                disabled={isPending}
                onCheckedChange={() => {
                  startTransition(async () => {
                    try {
                      await toggleAnnouncement(a.id, a.is_active);
                    } catch (e) {
                      console.error(e);
                      toast.error("Could not update the announcement. Please try again.");
                    }
                  });
                }}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
