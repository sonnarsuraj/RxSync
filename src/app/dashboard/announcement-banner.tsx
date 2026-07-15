"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle, Info, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export type Announcement = {
  id: number;
  title: string;
  message: string;
  type: "info" | "warning" | "success" | "destructive";
};

export function AnnouncementBanner({ announcements }: { announcements: Announcement[] }) {
  const [dismissed, setDismissed] = useState<number[]>([]);

  const activeAnnouncements = announcements.filter(a => !dismissed.includes(a.id));

  if (activeAnnouncements.length === 0) return null;

  return (
    <div className="flex flex-col w-full">
      {activeAnnouncements.map((announcement) => {
        const icons = {
          info: <Info className="h-5 w-5" />,
          warning: <AlertCircle className="h-5 w-5" />,
          success: <CheckCircle className="h-5 w-5" />,
          destructive: <XCircle className="h-5 w-5" />,
        };
        const colors = {
          info: "bg-blue-50 text-blue-900 border-blue-200",
          warning: "bg-yellow-50 text-yellow-900 border-yellow-200",
          success: "bg-green-50 text-green-900 border-green-200",
          destructive: "bg-destructive/15 text-destructive border-destructive/20",
        };

        return (
          <div 
            key={announcement.id} 
            className={`border-b p-3 flex items-start sm:items-center justify-between px-4 sm:px-6 gap-4 shadow-sm ${colors[announcement.type]}`}
          >
            <div className="flex items-start sm:items-center gap-3">
              <div className="mt-0.5 sm:mt-0">{icons[announcement.type]}</div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                <span className="font-semibold">{announcement.title}</span>
                <span className="hidden sm:inline opacity-50">-</span>
                <span className="text-sm opacity-90">{announcement.message}</span>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 hover:bg-black/5"
              onClick={() => setDismissed(prev => [...prev, announcement.id])}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}
