"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { setCommunityEntryHidden } from "@/lib/actions/admin-catalog";

export type CommunityEntry = {
  id: number;
  name: string;
  company: string | null;
  generic_name: string | null;
  category: string | null;
  store_count: number;
  hidden: boolean;
  created_at: string;
};

// Admin page: plain English like the rest of /admin.
export function CommunityEntries({ entries, total }: { entries: CommunityEntry[]; total: number }) {
  const [rows, setRows] = useState(entries);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [, startTransition] = useTransition();

  function toggle(entry: CommunityEntry) {
    setPendingId(entry.id);
    startTransition(async () => {
      const res = await setCommunityEntryHidden(entry.id, !entry.hidden);
      setPendingId(null);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setRows((prev) => prev.map((r) => (r.id === entry.id ? { ...r, hidden: !entry.hidden } : r)));
      toast.success(entry.hidden ? "Shown to all stores again" : "Hidden from all stores");
    });
  }

  const hiddenCount = rows.filter((r) => r.hidden).length;

  return (
    <Card>
      <CardHeader className="border-b pb-4">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Users className="size-4 text-primary" />
          Added by stores
          <Badge variant="secondary">{total} published</Badge>
          {hiddenCount > 0 ? <Badge variant="outline">{hiddenCount} hidden</Badge> : null}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          A medicine appears here once two different stores add it. Stores see it in the Add Medicine suggestions, below the
          verified ones. Hide anything wrong; a hidden entry stays hidden even if more stores add it.
        </p>
      </CardHeader>
      <CardContent className="px-0">
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Nothing yet. It fills as stores add medicines the catalog does not have.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Medicine</th>
                  <th className="px-4 py-2 text-left font-medium">Company</th>
                  <th className="hidden px-4 py-2 text-left font-medium md:table-cell">Salt</th>
                  <th className="px-4 py-2 text-center font-medium">Stores</th>
                  <th className="hidden px-4 py-2 text-left font-medium sm:table-cell">Published</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <tr key={entry.id} className={entry.hidden ? "border-t border-border/60 opacity-60" : "border-t border-border/60"}>
                    <td className="px-4 py-2 font-medium">
                      {entry.name}
                      {entry.hidden ? <Badge variant="outline" className="ml-2">Hidden</Badge> : null}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{entry.company || "—"}</td>
                    <td className="hidden px-4 py-2 text-muted-foreground md:table-cell">{entry.generic_name || "—"}</td>
                    <td className="px-4 py-2 text-center">{entry.store_count}</td>
                    <td className="hidden px-4 py-2 text-xs text-muted-foreground sm:table-cell">
                      {new Date(entry.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pendingId === entry.id}
                        onClick={() => toggle(entry)}
                        className="gap-1.5"
                      >
                        {entry.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                        {entry.hidden ? "Show" : "Hide"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
