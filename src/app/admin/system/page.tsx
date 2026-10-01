import { PageIntro } from "@/components/page-intro";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn, formatDate } from "@/lib/utils";
import { DeleteTestStoreButton } from "./delete-test-store-button";

// Free-tier ceilings this app runs under. Exceeding either fails silently
// for customers (writes start erroring / verification emails stop), so
// they're watched here instead of discovered from a support ticket.
const DB_LIMIT_BYTES = 500 * 1024 * 1024; // Supabase free plan
const EMAIL_DAILY_LIMIT = 500; // Gmail mailbox sending cap

type Usage = {
  db_bytes: number;
  emails_today: number;
  emails_failed_today: number;
  tables: { name: string; rows: number; bytes: number }[] | null;
  stores: { id: number; name: string; rows: number }[] | null;
};

function mb(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Meter({ label, used, limit, display }: { label: string; used: number; limit: number; display: string }) {
  const pct = Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{display} · {pct}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", pct >= 85 ? "bg-destructive" : pct >= 60 ? "bg-warning" : "bg-success")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default async function AdminSystemPage() {
  const supabase = await createClient();
  const admin = createAdminClient();

  const [{ data: usageData, error }, { data: stores }, { data: profiles }, usersRes] = await Promise.all([
    supabase.rpc("admin_platform_usage"),
    supabase.from("stores").select("id, name, created_at"),
    admin.from("profiles").select("id, store_id").not("store_id", "is", null),
    admin.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const usage = usageData as Usage | null;

  // Same rule as private.is_test_store: every login on @example.com (never the
  // name — an owner can rename their own store).
  const emailById = new Map((usersRes.data?.users ?? []).map((u) => [u.id, u.email ?? ""]));
  const emailsByStore = new Map<number, string[]>();
  for (const p of profiles ?? []) {
    const list = emailsByStore.get(p.store_id as number) ?? [];
    list.push(emailById.get(p.id) ?? "");
    emailsByStore.set(p.store_id as number, list);
  }
  const testStores = (stores ?? []).filter((s) => {
    const emails = emailsByStore.get(s.id) ?? [];
    return emails.length > 0 && emails.every((e) => e.toLowerCase().endsWith("@example.com"));
  });

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <PageIntro
        title="Platform Limits"
        description="Free-tier ceilings that would break the app silently if crossed — check before they become a customer complaint."
      />

      {error || !usage ? (
        <p className="text-sm text-destructive">Could not load usage: {error?.message ?? "no data"}</p>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col gap-5 pt-6">
              <Meter label="Database size (Supabase free: 500 MB)" used={usage.db_bytes} limit={DB_LIMIT_BYTES} display={mb(usage.db_bytes)} />
              <Meter
                label="Emails sent today (Gmail cap ≈ 500/day)"
                used={usage.emails_today}
                limit={EMAIL_DAILY_LIMIT}
                display={`${usage.emails_today} sent${usage.emails_failed_today ? ` · ${usage.emails_failed_today} failed` : ""}`}
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Largest tables</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Table</TableHead>
                      <TableHead className="text-right">Rows</TableHead>
                      <TableHead className="text-right">Size</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(usage.tables ?? []).slice(0, 12).map((tbl) => (
                      <TableRow key={tbl.name}>
                        <TableCell className="font-mono text-xs">{tbl.name}</TableCell>
                        <TableCell className="text-right">{Number(tbl.rows).toLocaleString("en-IN")}</TableCell>
                        <TableCell className="text-right">{mb(Number(tbl.bytes))}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Heaviest stores (rows of data)</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Store</TableHead>
                      <TableHead className="text-right">Rows</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(usage.stores ?? []).slice(0, 12).map((s) => (
                      <TableRow key={s.id}>
                        <TableCell>{s.name}</TableCell>
                        <TableCell className="text-right">{Number(s.rows).toLocaleString("en-IN")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Leftover test stores ({testStores.length})</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {testStores.length > 0 ? (
            testStores.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <span>
                  {s.name}
                  <span className="ml-2 text-xs text-muted-foreground">created {formatDate(s.created_at)}</span>
                </span>
                <DeleteTestStoreButton storeId={s.id} storeName={s.name} />
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No test stores found (stores whose logins are all @example.com).</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
