import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { Card, CardContent } from "@/components/ui/card";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getCurrentProfile, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { formatCurrency, formatDate } from "@/lib/utils";

const PAGE_SIZE = 50;

type Entry = {
  id: number;
  party_id: number;
  amount: number;
  note: string | null;
  created_at: string;
  created_by: string;
  party: { name: string; phone: string | null } | null;
};

/**
 * Everything that was carried over as an opening balance: who, how much, when, and who entered it. One row per
 * customer / supplier (corrections are summed), biggest first. For the owner and accountant to check an import
 * or a hand-entered balance against the old register. Positive = the party is owed by the other side (customer owes
 * the store / store owes the supplier), negative = the opposite.
 */
export async function OpeningBalancesReport({ kind, page: pageParam }: { kind: "customer" | "supplier"; page?: string }) {
  const profile = await getCurrentProfile();
  const listHref = kind === "customer" ? "/dashboard/customers" : "/dashboard/suppliers";
  if (!profile?.store_id || !canSetOpeningBalance(profile.role)) redirect(listHref);

  const t = await getTranslations("OpeningBalances");
  const supabase = await createClient();
  const storeId = profile.store_id;

  const table = kind === "customer" ? "customer_credit_transactions" : "supplier_payable_transactions";
  const idColumn = kind === "customer" ? "customer_id" : "supplier_id";
  const partyEmbed = kind === "customer" ? "customers(name, phone)" : "suppliers(name, phone)";

  const [{ data: raw }, { data: members }] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from(table)
        .select(`id, ${idColumn}, amount, note, created_at, created_by, party:${partyEmbed}`)
        .eq("store_id", storeId)
        .eq("is_opening", true)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    supabase.from("profiles").select("id, full_name").eq("store_id", storeId),
  ]);
  const nameById = new Map((members ?? []).map((m) => [m.id as string, m.full_name as string]));

  const entries: Entry[] = (raw as unknown as Record<string, unknown>[]).map((r) => ({
    id: r.id as number,
    party_id: r[idColumn] as number,
    amount: Number(r.amount),
    note: (r.note as string | null) ?? null,
    created_at: r.created_at as string,
    created_by: r.created_by as string,
    party: (r.party as Entry["party"]) ?? null,
  }));

  // One line per party: the corrections add up to the balance on record; show the first date and the latest entry's author.
  const byParty = new Map<number, { name: string; phone: string | null; total: number; firstAt: string; lastBy: string; note: string | null }>();
  for (const e of entries) {
    const cur = byParty.get(e.party_id);
    const note = e.note ? e.note.replace(/^Opening balance( \(brought forward\)| corrected \([^)]*\))?( - )?/, "").trim() || null : null;
    if (!cur) {
      byParty.set(e.party_id, { name: e.party?.name ?? "—", phone: e.party?.phone ?? null, total: e.amount, firstAt: e.created_at, lastBy: e.created_by, note });
    } else {
      cur.total = Math.round((cur.total + e.amount) * 100) / 100;
      cur.lastBy = e.created_by;
      if (note) cur.note = note;
    }
  }
  const rows = [...byParty.entries()]
    .map(([id, v]) => ({ id, ...v }))
    .filter((r) => r.total !== 0)
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || a.name.localeCompare(b.name));

  const owed = rows.filter((r) => r.total > 0).reduce((s, r) => s + r.total, 0);
  const advance = rows.filter((r) => r.total < 0).reduce((s, r) => s - r.total, 0);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(pageParam) || 1), totalPages);
  const paged = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const base = `${listHref}/opening-balances`;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link href={listHref} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
          <ArrowLeft className="h-4 w-4" />
          {t(kind === "customer" ? "backCustomer" : "backSupplier")}
        </Link>
        <h1 className="font-heading text-2xl font-bold tracking-tight">{t(kind === "customer" ? "titleCustomer" : "titleSupplier")}</h1>
        <p className="text-sm text-muted-foreground">{t(kind === "customer" ? "subtitleCustomer" : "subtitleSupplier")}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <MetricCard label={t(kind === "customer" ? "statCountCustomer" : "statCountSupplier")} value={rows.length} />
        <MetricCard label={t(kind === "customer" ? "statOwedCustomer" : "statOwedSupplier")} value={formatCurrency(owed)} tone="warning" />
        <MetricCard label={t(kind === "customer" ? "statAdvanceCustomer" : "statAdvanceSupplier")} value={formatCurrency(advance)} tone="success" />
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 px-0 pt-4">
          {totalPages > 1 ? (
            <div className="flex justify-end px-4">
              <PaginationBar
                page={page}
                totalPages={totalPages}
                totalItems={rows.length}
                pageSize={PAGE_SIZE}
                prevHref={`${base}?page=${page - 1}`}
                nextHref={`${base}?page=${page + 1}`}
                itemLabel="entries"
              />
            </div>
          ) : null}
          {paged.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("colName")}</TableHead>
                    <TableHead>{t("colPhone")}</TableHead>
                    <TableHead className="text-right">{t("colBalance")}</TableHead>
                    <TableHead>{t("colRecorded")}</TableHead>
                    <TableHead>{t("colBy")}</TableHead>
                    <TableHead>{t("colNote")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paged.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">
                        <Link href={`${listHref}/${r.id}`} className="hover:text-primary hover:underline">
                          {r.name}
                        </Link>
                      </TableCell>
                      <TableCell>{r.phone ?? "—"}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {r.total > 0 ? (
                          <span className="font-medium text-warning">{formatCurrency(r.total)}</span>
                        ) : (
                          <span className="font-medium text-success">
                            {formatCurrency(-r.total)} {t(kind === "customer" ? "advanceTagCustomer" : "advanceTagSupplier")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.firstAt)}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{nameById.get(r.lastBy) ?? "—"}</TableCell>
                      <TableCell className="max-w-[18rem] truncate text-xs text-muted-foreground">{r.note ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted-foreground">{t("empty")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
