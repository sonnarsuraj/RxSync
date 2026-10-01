"use client";

import { useState } from "react";
import { Plus, Megaphone, Info, CheckCircle2, AlertTriangle, AlertCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createAnnouncement } from "@/lib/actions/announcements";

const TEMPLATES = [
  {
    label: "🚀 Feature Release",
    type: "success",
    title: "GST export files are available in Reports",
    message: "You can download GSTR-1 (as JSON, or B2B and B2C as CSV) along with HSN and GSTR-3B summaries from the Reports page, to share with your CA.",
  },
  {
    label: "⚠️ System Maintenance",
    type: "warning",
    title: "Scheduled System Maintenance Notice",
    message: "RxSync may be briefly unavailable during planned maintenance. Please finish any open bills beforehand.",
  },
  {
    label: "📜 Store Details Reminder",
    type: "warning",
    title: "Reminder: keep your store details up to date",
    message: "Please check that the GSTIN, address and phone number shown on your invoices are current. You can update them under Settings.",
  },
];

export function AddAnnouncementDialog({ stores = [] }: { stores?: { id: number; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [type, setType] = useState("info");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState("all");
  const [storeFilter, setStoreFilter] = useState("");

  function applyTemplate(tpl: typeof TEMPLATES[0]) {
    setTitle(tpl.title);
    setType(tpl.type);
    setMessage(tpl.message);
  }

  async function action(formData: FormData) {
    setPending(true);
    setError(null);
    try {
      const res = await createAnnouncement(formData);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setOpen(false);
      setAudience("all");
      setTitle("");
      setMessage("");
      setType("info");
    } catch (e: unknown) {
      if (e instanceof Error) {
        setError(e.message);
      } else {
        setError(String(e));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button className="gap-2 font-semibold shadow-sm">
            <Plus className="h-4 w-4" />
            New Broadcast
          </Button>
        }
      />
      <DialogContent className="sm:max-w-[550px]">
        <form action={action}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-primary" />
              Create Platform Broadcast Alert
            </DialogTitle>
            <DialogDescription>
              This announcement will display as a high-visibility banner across all tenant pharmacy dashboards immediately.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            {/* Quick Templates */}
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground flex items-center gap-1 font-semibold">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Quick Templates:
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent transition-colors"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="title" className="text-xs font-semibold">
                Broadcast Title
              </Label>
              <Input
                id="title"
                name="title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Scheduled System Maintenance"
                className="h-10 text-sm"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="type" className="text-xs font-semibold">
                Category / Priority Level
              </Label>
              <Select name="type" value={type} onValueChange={(val) => setType(val || "info")}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="info">Info Notice (Blue)</SelectItem>
                  <SelectItem value="success">Feature Release (Green)</SelectItem>
                  <SelectItem value="warning">System Warning (Yellow)</SelectItem>
                  <SelectItem value="destructive">Urgent Alert (Red)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="message" className="text-xs font-semibold">
                Announcement Message
              </Label>
              <Textarea
                id="message"
                name="message"
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Enter details of the broadcast message..."
                className="min-h-[90px] text-sm"
              />
            </div>

            <div className="grid gap-3 rounded-xl border border-border p-3">
              <div className="grid gap-2">
                <Label htmlFor="audience" className="text-xs font-semibold">Who should see it</Label>
                <select
                  id="audience"
                  name="audience"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  className="flex h-9 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="all">All pharmacies</option>
                  <option value="trial">Trial stores only</option>
                  <option value="pro">Pro (paying) stores only</option>
                  <option value="free">Free plan stores only</option>
                  <option value="stores">Specific stores…</option>
                </select>
              </div>
              {audience === "stores" ? (
                <div className="grid gap-1.5">
                  <input
                    value={storeFilter}
                    onChange={(e) => setStoreFilter(e.target.value)}
                    placeholder="Filter stores…"
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  />
                  <div className="flex max-h-36 flex-col gap-1 overflow-y-auto rounded-md border border-border p-2">
                    {stores
                      .filter((s) => s.name.toLowerCase().includes(storeFilter.toLowerCase()))
                      .map((s) => (
                        <label key={s.id} className="flex items-center gap-2 text-xs">
                          <input type="checkbox" name="target_store_ids" value={s.id} className="accent-primary" />
                          {s.name}
                        </label>
                      ))}
                  </div>
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="starts_at" className="text-xs font-semibold">Show from (optional)</Label>
                  <input id="starts_at" name="starts_at" type="datetime-local" className="h-9 rounded-xl border border-input bg-background px-2 text-xs" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ends_at" className="text-xs font-semibold">Hide after (optional)</Label>
                  <input id="ends_at" name="ends_at" type="datetime-local" className="h-9 rounded-xl border border-input bg-background px-2 text-xs" />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">Times are India time. Leave empty to show immediately and until you turn it off.</p>
            </div>

            {/* Real-time Banner Live Preview */}
            {(title || message) && (
              <div className="flex flex-col gap-1.5 rounded-xl border bg-muted/20 p-3">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Live Pharmacy Dashboard Banner Preview:
                </span>
                <div
                  className={`flex items-start gap-3 rounded-lg border p-3 text-xs font-medium ${
                    type === "success"
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-300"
                      : type === "warning"
                      ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-300"
                      : type === "destructive"
                      ? "bg-destructive/10 border-destructive/30 text-destructive"
                      : "bg-blue-500/10 border-blue-500/30 text-blue-900 dark:text-blue-300"
                  }`}
                >
                  {type === "success" && <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />}
                  {type === "warning" && <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />}
                  {type === "destructive" && <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                  {type === "info" && <Info className="h-4 w-4 shrink-0 mt-0.5" />}
                  <div>
                    <strong className="block font-bold">{title || "Broadcast Title"}</strong>
                    <span className="opacity-90">{message || "Announcement details preview..."}</span>
                  </div>
                </div>
              </div>
            )}

            {error && <p className="text-sm font-medium text-destructive">{error}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending} className="font-semibold" loading={pending}>
              {pending ? "Broadcasting..." : "Broadcast Now"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
