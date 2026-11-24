import { PageIntro } from "@/components/page-intro";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

// Messages the offline assistant (src/lib/chat-offline.ts) couldn't answer, most frequent first. Each common one
// is a rule (plus a test line in scripts/test-chat-offline.cjs) waiting to be written. Platform admins only: the
// admin layout gates the route and RLS on chat_misses lets only platform admins read it.

type MissRow = {
  store_id: number;
  sample: string;
  hits: number;
  last_seen: string;
  stores: { name: string } | null;
};

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export default async function AdminChatMissesPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chat_misses")
    .select("store_id, sample, hits, last_seen, stores(name)")
    .order("hits", { ascending: false })
    .order("last_seen", { ascending: false })
    .limit(300)
    .returns<MissRow[]>();

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Assistant misses"
        description="Messages the assistant couldn't answer, most frequent first. Add a rule in src/lib/chat-offline.ts for the common ones."
      />

      <Card>
        <CardContent className="p-0">
          {error ? (
            <p className="p-6 text-sm text-destructive">
              Couldn&apos;t load the miss log. If this is a new setup, apply migration 20261124150000_chat_misses.sql.
            </p>
          ) : !data?.length ? (
            <p className="p-6 text-sm text-muted-foreground">No misses recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-secondary/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Message</th>
                    <th className="px-4 py-2.5 text-right font-medium">Times</th>
                    <th className="px-4 py-2.5 font-medium">Store</th>
                    <th className="px-4 py-2.5 font-medium">Last asked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.map((row) => (
                    <tr key={`${row.store_id}-${row.sample}`}>
                      <td className="max-w-[28rem] break-words px-4 py-2.5">{row.sample}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{row.hits}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{row.stores?.name ?? `Store ${row.store_id}`}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{dateFmt.format(new Date(row.last_seen))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
