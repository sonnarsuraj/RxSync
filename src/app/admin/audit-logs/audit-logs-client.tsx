"use client";

import { useState } from "react";
import { ShieldCheck, Search, Filter, Terminal, User, Store, Calendar, Laptop } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateTime } from "@/lib/utils";

export type AuditLogItem = {
  id: string;
  created_at: string;
  action: string;
  actor_id: string | null;
  actor_name?: string;
  actor_email?: string;
  store_id: number | null;
  store_name?: string;
  target_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
};

function getActionBadgeVariant(action: string): "default" | "secondary" | "destructive" | "outline" {
  if (action.includes("impersonate") || action.includes("delete") || action.includes("suspend")) {
    return "destructive";
  }
  if (action.includes("mfa") || action.includes("password")) {
    return "secondary";
  }
  if (action.includes("plan") || action.includes("store")) {
    return "default";
  }
  return "outline";
}

export function AuditLogsClient({ initialLogs }: { initialLogs: AuditLogItem[] }) {
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const filteredLogs = initialLogs.filter((log) => {
    const matchesSearch =
      (log.action ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (log.actor_name ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (log.actor_email ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (log.store_name ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (log.ip_address ?? "").toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;

    if (actionFilter === "impersonation") {
      return log.action.includes("impersonat");
    }
    if (actionFilter === "auth") {
      return log.action.includes("login") || log.action.includes("mfa") || log.action.includes("password");
    }
    if (actionFilter === "store") {
      return log.action.includes("store") || log.action.includes("plan");
    }
    return true;
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by action, actor name, store, or IP..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            variant={actionFilter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setActionFilter("all")}
          >
            All Logs ({initialLogs.length})
          </Button>
          <Button
            variant={actionFilter === "impersonation" ? "default" : "outline"}
            size="sm"
            onClick={() => setActionFilter("impersonation")}
          >
            Impersonations
          </Button>
          <Button
            variant={actionFilter === "auth" ? "default" : "outline"}
            size="sm"
            onClick={() => setActionFilter("auth")}
          >
            Auth & Security
          </Button>
          <Button
            variant={actionFilter === "store" ? "default" : "outline"}
            size="sm"
            onClick={() => setActionFilter("store")}
          >
            Store Actions
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Timestamp</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Store</TableHead>
              <TableHead>IP Address</TableHead>
              <TableHead className="text-right">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredLogs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  No security audit events match your filters.
                </TableCell>
              </TableRow>
            ) : (
              filteredLogs.map((log) => (
                <TableRow key={log.id} className="hover:bg-muted/40 transition-colors">
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {formatDateTime(log.created_at)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={getActionBadgeVariant(log.action)} className="font-mono text-[11px]">
                      {log.action}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="text-xs font-medium">{log.actor_name || "System"}</span>
                      <span className="text-[11px] text-muted-foreground">{log.actor_email || "N/A"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-medium">
                    {log.store_name ? (
                      <span className="flex items-center gap-1">
                        <Store className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        {log.store_name}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Global Platform</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs font-mono text-muted-foreground">
                    {log.ip_address || "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedLog(log)}
                      className="h-7 text-xs"
                    >
                      Inspect Payload
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={Boolean(selectedLog)} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-mono text-base">
              <Terminal className="h-4 w-4 text-primary" />
              {selectedLog?.action}
            </DialogTitle>
            <DialogDescription>
              Security Event Metadata Payload
            </DialogDescription>
          </DialogHeader>

          {selectedLog ? (
            <div className="flex flex-col gap-4 py-2">
              <dl className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/40 p-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">Actor</dt>
                  <dd className="font-semibold">{selectedLog.actor_name || "System Actor"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Store</dt>
                  <dd className="font-semibold">{selectedLog.store_name || "Global Platform"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Timestamp</dt>
                  <dd className="font-medium">{formatDateTime(selectedLog.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">IP Address</dt>
                  <dd className="font-mono">{selectedLog.ip_address || "N/A"}</dd>
                </div>
              </dl>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">Event Payload JSON:</span>
                <pre className="rounded-xl border bg-slate-950 p-4 font-mono text-xs text-emerald-400 overflow-x-auto max-h-60">
                  {JSON.stringify(selectedLog.details, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
