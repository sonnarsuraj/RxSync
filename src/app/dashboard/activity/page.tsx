import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageIntro } from "@/components/page-intro";
import { Card, CardContent } from "@/components/ui/card";
import { PaginationBar } from "@/components/ui/pagination-bar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

const PAGE_SIZE = 50;

type AuditRow = {
  id: string;
  created_at: string;
  actor_id: string | null;
  action: string;
  target_id: string | null;
  details: Record<string, unknown> | null;
};

// Pulls the human-meaningful bits out of an audit row's details JSON —
// reason first (that's the "why"), then whatever names/numbers identify it.
function summarize(details: Record<string, unknown> | null): string {
  if (!details) return "";
  const parts: string[] = [];
  const pick = (key: string, prefix = "") => {
    const value = details[key];
    if (value !== undefined && value !== null && value !== "") parts.push(`${prefix}${String(value)}`);
  };
  pick("sale_number", "#");
  pick("receipt");
  pick("source_name");
  if (details.source_name && details.target_name) parts.push(`→ ${String(details.target_name)}`);
  pick("amount", "₹");
  // Opening balance: "₹0 → ₹1,500" (previous -> new), plus the optional note.
  if (details.previous !== undefined && details.new !== undefined) {
    const money = (v: unknown) => `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    parts.push(`opening ${money(details.previous)} → ${money(details.new)}`);
    if (details.as_of) parts.push(`as of ${String(details.as_of).slice(0, 10)}`);
  }
  // Bulk imports: how many were added and how many balances were recorded.
  if (details.created !== undefined && details.rows !== undefined) {
    parts.push(`${String(details.created)} added`);
    if (Number(details.existing)) parts.push(`${String(details.existing)} already existed`);
    if (Number(details.balancesSet)) parts.push(`${String(details.balancesSet)} balances`);
    if (Number(details.failed)) parts.push(`${String(details.failed)} failed`);
  }
  if (details.deleted !== undefined && details.kept !== undefined) {
    parts.push(`${String(details.deleted)} removed`);
    if (Number(details.kept)) parts.push(`${String(details.kept)} kept (already in use)`);
    if (Number(details.reversed)) parts.push(`${String(details.reversed)} balances reversed`);
  }
  pick("fullName");
  pick("quantity_delta", "qty ");
  pick("updated", "updated: ");
  pick("role", "role: ");
  pick("reason", "“");
  pick("note", "“");
  const before = details.before as Record<string, unknown> | undefined;
  const after = details.after as Record<string, unknown> | undefined;
  if (before && after) {
    for (const key of Object.keys(after)) {
      if (String(before[key]) !== String(after[key])) parts.push(`${key}: ${String(before[key])} → ${String(after[key])}`);
    }
  }
  return parts
    .map((p) => (p.startsWith("“") ? `${p}”` : p))
    .join(" · ");
}

/**
 * Owner-only view of this store's audit_logs: who cancelled, reversed,
 * merged or bulk-edited what, and why. RLS (audit_logs_store_owner_select)
 * already limits reads to owners of this store; the redirect just avoids
 * showing other roles an always-empty page.
 */
export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const profile = await getCurrentProfile();
  if (!profile?.store_id) redirect("/dashboard");
  if (profile.role !== "owner" && profile.role !== "platform_admin") redirect("/dashboard");

  const t = await getTranslations("Corrections");
  const tSettings = await getTranslations("Settings");
  const supabase = await createClient();

  const page = Math.max(1, Number(pageParam) || 1);
  const from = (page - 1) * PAGE_SIZE;

  const [{ data: rows, count }, { data: members }] = await Promise.all([
    supabase
      .from("audit_logs")
      .select("id, created_at, actor_id, action, target_id, details", { count: "exact" })
      .eq("store_id", profile.store_id)
      .order("created_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1)
      .returns<AuditRow[]>(),
    supabase.from("profiles").select("id, full_name").eq("store_id", profile.store_id),
  ]);

  const nameById = new Map((members ?? []).map((m) => [m.id as string, m.full_name as string]));

  // Entries about one customer / supplier (opening balances) only carry its id; show the name next to the details.
  const partyIds = (kind: "customer" | "supplier") =>
    [...new Set((rows ?? []).filter((r) => r.action.startsWith(`${kind}.`) && r.target_id && /^\d+$/.test(r.target_id)).map((r) => Number(r.target_id)))];
  const customerIds = partyIds("customer");
  const supplierIds = partyIds("supplier");
  const [{ data: customerNames }, { data: supplierNames }] = await Promise.all([
    customerIds.length > 0
      ? supabase.from("customers").select("id, name").eq("store_id", profile.store_id).in("id", customerIds)
      : Promise.resolve({ data: [] as { id: number; name: string }[] }),
    supplierIds.length > 0
      ? supabase.from("suppliers").select("id, name").eq("store_id", profile.store_id).in("id", supplierIds)
      : Promise.resolve({ data: [] as { id: number; name: string }[] }),
  ]);
  const partyName = new Map<string, string>([
    ...(customerNames ?? []).map((c) => [`customer.${c.id}`, c.name] as [string, string]),
    ...(supplierNames ?? []).map((c) => [`supplier.${c.id}`, c.name] as [string, string]),
  ]);
  const totalItems = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      {/* This page is opened from Settings (menu row), so give it a way back. */}
      <Link
        href="/dashboard/settings"
        className="-mb-3 inline-flex w-fit items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-muted"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {tSettings("navBack")}
      </Link>
      <PageIntro title={t("activityLogTitle")} description={t("activityLogSubtitle")} />

      <Card>
        <CardContent className="flex flex-col gap-3 px-0">
          <div className="flex justify-end px-4">
            <PaginationBar
              page={Math.min(page, totalPages)}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={PAGE_SIZE}
              prevHref={`/dashboard/activity?page=${Math.min(page, totalPages) - 1}`}
              nextHref={`/dashboard/activity?page=${Math.min(page, totalPages) + 1}`}
              itemLabel="entries"
            />
          </div>
          {rows && rows.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("activityWhen")}</TableHead>
                    <TableHead>{t("activityWho")}</TableHead>
                    <TableHead>{t("activityWhat")}</TableHead>
                    <TableHead>{t("activityDetails")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const actionKey = `actions.${row.action.replace(/\./g, "_")}`;
                    return (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTime(row.created_at)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {(row.actor_id && nameById.get(row.actor_id)) ||
                            (row.action.startsWith("admin.") ? t("actorSupport") : "—")}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-medium">
                          {t.has(actionKey) ? t(actionKey) : row.action}
                        </TableCell>
                        <TableCell className="max-w-[26.25rem] text-xs text-muted-foreground">
                          {(() => {
                            const who = row.target_id ? partyName.get(`${row.action.split(".")[0]}.${row.target_id}`) : undefined;
                            const text = summarize(row.details);
                            return [who, text].filter(Boolean).join(" · ") || "—";
                          })()}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted-foreground">{t("activityEmpty")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
