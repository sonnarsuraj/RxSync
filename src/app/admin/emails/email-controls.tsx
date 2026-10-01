"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, Copy, KeyRound, Newspaper, Play, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  connectEmailScheduler,
  generateCronSecret,
  runDueSummariesNow,
  runRenewalRemindersNow,
  sendDigestToMe,
  setDailySummaryMasterSwitch,
  setEmailAutomation,
} from "@/lib/actions/admin-emails";

export function MasterSwitch({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-3 text-sm">
      <Switch
        checked={enabled}
        disabled={pending}
        onCheckedChange={(next) =>
          start(async () => {
            const r = await setDailySummaryMasterSwitch(next);
            if (r.error) toast.error(r.error);
            else toast.success(next ? "Daily sales emails are ON for all stores" : "Daily sales emails are PAUSED for all stores");
            router.refresh();
          })
        }
      />
      <span>
        <span className="font-semibold">Daily sales emails</span>
        <span className="block text-xs text-muted-foreground">
          {enabled ? "On: stores get their report at their scheduled time" : "Paused platform-wide: nothing is sent"}
        </span>
      </span>
    </label>
  );
}

export function SchedulerActions({ connected }: { connected: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [secret, setSecret] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={connected ? "outline" : "default"}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await connectEmailScheduler();
              if (r.error) toast.error(r.error);
              else toast.success(r.message ?? "Scheduler connected");
              router.refresh();
            })
          }
        >
          <PlugZap className="mr-1.5 h-4 w-4" />
          {connected ? "Reconnect scheduler" : "Connect scheduler"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await runDueSummariesNow();
              if (r.error) toast.error(r.error);
              else toast.success(r.message ?? "Done");
              router.refresh();
            })
          }
        >
          <Play className="mr-1.5 h-4 w-4" />
          Run due now
        </Button>
        {!connected ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await generateCronSecret();
                if (r.secret) setSecret(r.secret);
              })
            }
          >
            <KeyRound className="mr-1.5 h-4 w-4" />
            Generate a CRON_SECRET
          </Button>
        ) : null}
      </div>
      {secret ? (
        <div className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-xs">
          <p className="mb-1.5 text-muted-foreground">
            Add this in Vercel → Settings → Environment Variables as <code className="font-semibold">CRON_SECRET</code>, redeploy,
            then press “Connect scheduler” on the live site.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all rounded bg-card px-2 py-1 font-mono">{secret}</code>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="Copy"
              onClick={() => {
                void navigator.clipboard.writeText(secret);
                toast.success("Copied");
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AutomationControls({ renewals, digest }: { renewals: boolean; digest: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const save = (next: { renewals: boolean; digest: boolean }) =>
    start(async () => {
      const r = await setEmailAutomation(next);
      if (r.error) toast.error(r.error);
      else toast.success("Saved");
      router.refresh();
    });

  const act = (fn: () => Promise<{ error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.error) toast.error(r.error);
      else toast.success(r.message ?? "Done");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-3 border-t border-dashed border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={renewals} disabled={pending} onCheckedChange={(v) => save({ renewals: v, digest })} />
          <span>
            <span className="font-semibold">Renewal &amp; trial reminders</span>
            <span className="block text-xs text-muted-foreground">To owners: 7 days before, due day, grace, final warning, lapsed</span>
          </span>
        </label>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(runRenewalRemindersNow)}>
          <BellRing className="mr-1.5 h-4 w-4" />
          Run now
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={digest} disabled={pending} onCheckedChange={(v) => save({ renewals, digest: v })} />
          <span>
            <span className="font-semibold">My daily brief</span>
            <span className="block text-xs text-muted-foreground">Churn risks, renewals, trials, signups: every morning to admins</span>
          </span>
        </label>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(sendDigestToMe)}>
          <Newspaper className="mr-1.5 h-4 w-4" />
          Send me today&apos;s
        </Button>
      </div>
    </div>
  );
}
