"use client";

import type { LucideIcon } from "lucide-react";
import { useState, useTransition, useMemo } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Megaphone,
  AlertTriangle,
  Info,
  CheckCircle2,
  AlertCircle,
  Search,
  Filter,
  X,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toggleAnnouncement } from "@/lib/actions/announcements";

type Announcement = {
  id: number;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "destructive" | string;
  is_active: boolean;
  created_at: string;
  audience?: string;
  target_store_ids?: number[] | null;
  starts_at?: string | null;
  ends_at?: string | null;
};

const AUDIENCE_LABEL: Record<string, string> = {
  all: "All stores",
  trial: "Trial stores",
  pro: "Pro stores",
  free: "Free stores",
  stores: "Chosen stores",
};

function scheduleLabel(a: Announcement): string | null {
  const now = Date.now();
  const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  if (a.starts_at && new Date(a.starts_at).getTime() > now) return `Starts ${fmt(a.starts_at)}`;
  if (a.ends_at && new Date(a.ends_at).getTime() < now) return `Ended ${fmt(a.ends_at)}`;
  if (a.ends_at) return `Until ${fmt(a.ends_at)}`;
  return null;
}

const TYPE_CONFIG: Record<
  string,
  { label: string; bg: string; text: string; border: string; icon: LucideIcon }
> = {
  info: {
    label: "Info Notice",
    bg: "bg-primary/10",
    text: "text-primary font-semibold",
    border: "border-primary/30",
    icon: Info,
  },
  success: {
    label: "New Feature",
    bg: "bg-emerald-500/10 dark:bg-emerald-500/20",
    text: "text-emerald-600 dark:text-emerald-400",
    border: "border-emerald-500/30",
    icon: CheckCircle2,
  },
  warning: {
    label: "Warning",
    bg: "bg-amber-500/10 dark:bg-amber-500/20",
    text: "text-amber-600 dark:text-amber-400",
    border: "border-amber-500/30",
    icon: AlertTriangle,
  },
  destructive: {
    label: "Urgent Alert",
    bg: "bg-destructive/10 dark:bg-destructive/20",
    text: "text-destructive",
    border: "border-destructive/30",
    icon: AlertCircle,
  },
};

export function AnnouncementListClient({
  announcements,
}: {
  announcements: Announcement[];
}) {
  const [isPending, startTransition] = useTransition();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");

  const filteredAnnouncements = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return announcements.filter((a) => {
      if (selectedStatus === "live" && !a.is_active) return false;
      if (selectedStatus === "inactive" && a.is_active) return false;
      if (selectedType !== "all" && a.type !== selectedType) return false;

      if (q) {
        return a.title.toLowerCase().includes(q) || a.message.toLowerCase().includes(q);
      }

      return true;
    });
  }, [announcements, searchQuery, selectedType, selectedStatus]);

  const activeCount = useMemo(() => announcements.filter((a) => a.is_active).length, [announcements]);
  const typeCounts = useMemo(() => {
    const counts = { info: 0, success: 0, warning: 0, destructive: 0 };
    announcements.forEach((a) => {
      if (a.type in counts) counts[a.type as keyof typeof counts]++;
    });
    return counts;
  }, [announcements]);

  const isFiltering = searchQuery.trim() !== "" || selectedType !== "all" || selectedStatus !== "all";

  return (
    <div className="flex flex-col gap-6">
      {/* Platform Announcements Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricCard
          label="Currently Live Alerts"
          value={activeCount}
          hint={`Active on pharmacy dashboards (${announcements.length} total)`}
          tone="success"
        />
        <MetricCard
          label="Feature Updates"
          value={typeCounts.success}
          hint="Product release broadcasts"
          tone="success"
        />
        <MetricCard
          label="System Warnings"
          value={typeCounts.warning}
          hint="Maintenance notices"
          tone="warning"
        />
        <MetricCard
          label="Urgent Broadcasts"
          value={typeCounts.destructive}
          hint="High priority platform alerts"
          tone={typeCounts.destructive > 0 ? "destructive" : "default"}
        />
      </div>

      {/* Broadcast History Table Card */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border/40 pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <Megaphone className="h-4 w-4 text-primary" />
            Announcement History
          </CardTitle>
          <span className="text-xs text-muted-foreground font-medium">
            Global notifications active across store dashboards
          </span>
        </CardHeader>
        <div className="p-4 border-b border-border/40 bg-muted/20">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search broadcasts by title or message..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-9 h-10 text-sm bg-background focus:bg-background"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-1 shrink-0">
                <span className="px-2 text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <Filter className="h-3 w-3" /> Type:
                </span>
                {["all", "info", "success", "warning", "destructive"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSelectedType(t)}
                    className={
                      selectedType === t
                        ? "rounded-md bg-muted px-2.5 py-1 text-xs font-bold shadow-2xs capitalize text-foreground"
                        : "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground capitalize"
                    }
                  >
                    {t === "destructive" ? "Urgent" : t}
                  </button>
                ))}
              </div>

              {isFiltering ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedType("all");
                    setSelectedStatus("all");
                  }}
                  className="h-9 text-xs text-destructive hover:bg-destructive/10 shrink-0"
                >
                  Reset
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Status</TableHead>
                <TableHead>Category Type</TableHead>
                <TableHead>Broadcast Content</TableHead>
                <TableHead>Broadcast Date</TableHead>
                <TableHead className="text-right pr-4">Live Toggle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredAnnouncements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-36 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2 py-4">
                      <Megaphone className="h-8 w-8 text-muted-foreground/50" />
                      <p className="font-semibold text-sm">No broadcast announcements found</p>
                      <p className="text-xs">Create a new broadcast using the button above.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredAnnouncements.map((a) => {
                  const config = TYPE_CONFIG[a.type] || TYPE_CONFIG.info;
                  const IconComponent = config.icon;

                  return (
                    <TableRow key={a.id} className="hover:bg-muted/40 transition-colors">
                      <TableCell className="pl-4">
                        <Badge
                          variant={a.is_active ? "default" : "outline"}
                          className={
                            a.is_active
                              ? "bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] gap-1 font-semibold"
                              : "text-[10px] text-muted-foreground"
                          }
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              a.is_active ? "bg-white animate-pulse" : "bg-muted-foreground"
                            }`}
                          />
                          {a.is_active ? "Live Alert" : "Inactive"}
                          {" · "}
                          {AUDIENCE_LABEL[a.audience ?? "all"] ?? "All stores"}
                          {a.audience === "stores" && a.target_store_ids ? ` (${a.target_store_ids.length})` : ""}
                          {scheduleLabel(a) ? ` · ${scheduleLabel(a)}` : ""}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${config.bg} ${config.text} ${config.border}`}
                        >
                          <IconComponent className="h-3.5 w-3.5" />
                          {config.label}
                        </span>
                      </TableCell>
                      <TableCell>
                        <p className="font-bold text-xs text-foreground">{a.title}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{a.message}</p>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground font-mono">
                        {format(new Date(a.created_at), "dd MMM yyyy, hh:mm a")}
                      </TableCell>
                      <TableCell className="text-right pr-4">
                        <Switch
                          checked={a.is_active}
                          disabled={isPending}
                          onCheckedChange={() => {
                            startTransition(async () => {
                              try {
                                await toggleAnnouncement(a.id, a.is_active);
                                toast.success(
                                  a.is_active
                                    ? "Announcement deactivated!"
                                    : "Announcement is now live on all store dashboards!"
                                );
                              } catch (e) {
                                console.error(e);
                                toast.error("Could not update announcement status.");
                              }
                            });
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
