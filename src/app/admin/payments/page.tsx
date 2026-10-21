import Link from "next/link";
import { PageIntro } from "@/components/page-intro";
import { MetricCard } from "@/components/metric-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { PAYMENT_GRACE_DAYS, paidPeriodState } from "@/lib/auth/account-access";
import { VoidPaymentButton } from "./void-payment-button";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import { PLAN_PRICE, inr, isPlanTerm } from "@/lib/plans";

// Always live: payments, renewals and checkout attempts are read from the database on every request.
export const dynamic = "force-dynamic";

/** WhatsApp renewal nudge that names the store's package and its price when one is on record. */
function renewalMessage(storeName: string, paidUntil: string, planTerm: unknown) {
  const term = isPlanTerm(planTerm) ? planTerm : null;
  const label = term === "6m" ? "6-month" : term === "12m" ? "12-month" : "Pro";
  const price = term ? ` (${inr(PLAN_PRICE[term])})` : "";
  return `Namaste! Your RxSync ${label} plan for ${storeName} is paid until ${paidUntil}. To renew${price} and keep billing without interruption, reply here and we'll share payment details.`;
}

const METHOD_LABEL: Record<string, string> = {
  upi: "UPI",
  bank_transfer: "Bank",
  cash: "Cash",
  cheque: "Cheque",
  gateway: "Gateway",
  other: "Other",
};

export default async function AdminPaymentsPage() {
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthDate = new Date();
  lastMonthDate.setDate(1);
  lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const lastMonthStart = lastMonthDate.toISOString().slice(0, 7) + "-01";

  const [{ data: payments }, { data: stores }, { data: needsReview }, { data: attempts }] = await Promise.all([
    supabase
      .from("subscription_payments")
      .select("id, store_id, store_name, receipt_number, amount, method, paid_on, period_start, period_end, reference, voided_at")
      .order("paid_on", { ascending: false })
      .order("id", { ascending: false })
      .limit(300),
    supabase
      .from("stores")
      .select("id, name, phone, plan, plan_term, subscription_status, is_active, paid_until")
      .eq("subscription_status", "active")
      .eq("plan", "pro")
      .not("paid_until", "is", null),
    supabase
      .from("razorpay_orders")
      .select("id, store_id, amount_paise, plan_term, paid_at, razorpay_payment_id")
      .eq("status", "needs_review")
      .order("paid_at", { ascending: false })
      .limit(20),
    supabase
      .from("razorpay_orders")
      .select("id, store_id, plan_term, kind, amount_paise, status, razorpay_payment_id, created_at, paid_at")
      .order("created_at", { ascending: false })
      .limit(25),
  ]);
  const attemptStoreIds = [...new Set((attempts ?? []).map((a) => a.store_id).filter((id): id is number => id !== null))];
  const { data: attemptStores } = attemptStoreIds.length
    ? await supabase.from("stores").select("id, name").in("id", attemptStoreIds)
    : { data: [] as { id: number; name: string }[] };
  const attemptStoreName = new Map((attemptStores ?? []).map((st) => [st.id, st.name]));

  const valid = (payments ?? []).filter((p) => !p.voided_at);
  const sum = (rows: typeof valid) => rows.reduce((s, p) => s + Number(p.amount), 0);
  const thisMonth = sum(valid.filter((p) => p.paid_on >= monthStart));
  const lastMonth = sum(valid.filter((p) => p.paid_on >= lastMonthStart && p.paid_on < monthStart));
  const lifetime = sum(valid);

  const withDays = (stores ?? []).map((s) => ({ ...s, ...paidPeriodState(s.paid_until as string) }));
  const dueSoon = withDays.filter((s) => s.renewalDue && !s.lockedOut).sort((a, b) => a.daysLeft - b.daysLeft);
  const lapsed = withDays.filter((s) => s.lockedOut);

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <PageIntro
        title="Subscription Payments"
        description="Money actually received, who is due for renewal, and who has lapsed. Record payments from a store's row menu."
      />

      {needsReview && needsReview.length > 0 ? (
        <div className="rounded-xl border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 p-4 text-sm">
          <p className="font-semibold text-warning">
            {needsReview.length} online payment{needsReview.length > 1 ? "s" : ""} need review
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            These stores paid online while closed or suspended. The money is recorded but access was not restored.
            Reopen the store (or refund in Razorpay) and void the payment if needed.
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-xs">
            {needsReview.map((o) => (
              <li key={o.id}>
                Store #{o.store_id} · {formatCurrency(o.amount_paise / 100)} · {o.plan_term} · {o.razorpay_payment_id}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricCard label="Collected this month" value={formatCurrency(thisMonth)} hint={`Last month ${formatCurrency(lastMonth)}`} tone="success" />
        <MetricCard label="Renewals due (7 days + grace)" value={dueSoon.length} hint="Collect before access stops" tone={dueSoon.length ? "warning" : "default"} />
        <MetricCard label="Lifetime collected" value={formatCurrency(lifetime)} hint={`${valid.length} payments · ${lapsed.length} lapsed stores`} />
      </div>

      {dueSoon.length > 0 || lapsed.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Renewals to chase</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {[...dueSoon, ...lapsed].map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <Link href={`/admin/stores/${s.id}`} className="font-medium hover:underline">{s.name}</Link>
                  {s.plan_term ? <Badge variant="outline">{s.plan_term === "6m" ? "6 mo" : "12 mo"}</Badge> : null}
                </span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  Paid until {formatDate(s.paid_until as string)}
                  {s.daysLeft >= 0 ? (
                    <Badge variant="warning">{s.daysLeft === 0 ? "ends today" : `${s.daysLeft}d left`}</Badge>
                  ) : s.daysLeft >= -PAYMENT_GRACE_DAYS ? (
                    <Badge variant="destructive">in grace · {PAYMENT_GRACE_DAYS + s.daysLeft}d before lockout</Badge>
                  ) : (
                    <Badge variant="destructive">locked out</Badge>
                  )}
                  {s.phone ? (
                    <a
                      className="text-primary hover:underline"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={buildWhatsAppShareUrl(
                        s.phone,
                        renewalMessage(s.name, s.paid_until as string, s.plan_term),

                      )}
                    >
                      WhatsApp
                    </a>
                  ) : null}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Online checkout attempts</CardTitle>
          <p className="text-xs text-muted-foreground">
            Every time an owner opened Razorpay checkout (newest first). &quot;Not paid&quot; means they started and did not
            finish; a paid one appears in All payments below.
          </p>
        </CardHeader>
        <CardContent className="px-0">
          {attempts && attempts.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Started</TableHead>
                    <TableHead>Store</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attempts.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {new Date(a.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}
                      </TableCell>
                      <TableCell>
                        {a.store_id !== null ? (
                          <Link href={`/admin/stores/${a.store_id}`} className="hover:underline">
                            {attemptStoreName.get(a.store_id) ?? `Store #${a.store_id}`}
                          </Link>
                        ) : (
                          "(deleted)"
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {a.plan_term === "6m" ? "6 months" : "12 months"}
                        {a.kind === "upgrade" ? <span className="ml-1 text-muted-foreground">(upgrade)</span> : null}
                      </TableCell>
                      <TableCell>
                        {a.status === "paid" ? (
                          <Badge variant="success">Paid</Badge>
                        ) : a.status === "needs_review" ? (
                          <Badge variant="warning">Paid, needs review</Badge>
                        ) : (
                          <Badge variant="secondary">Not paid</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-semibold">{formatCurrency(a.amount_paise / 100)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted-foreground">No online checkout has been started yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All payments</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {payments && payments.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt</TableHead>
                    <TableHead>Store</TableHead>
                    <TableHead>Paid on</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((p) => (
                    <TableRow key={p.id} className={p.voided_at ? "opacity-60" : undefined}>
                      <TableCell className="whitespace-nowrap">
                        <Link href={`/subscription-receipt/${p.id}`} target="_blank" className="font-medium hover:underline">
                          {p.receipt_number}
                        </Link>
                        {p.voided_at ? <Badge variant="destructive" className="ml-2">Void</Badge> : null}
                      </TableCell>
                      <TableCell>{p.store_id !== null ? <Link href={`/admin/stores/${p.store_id}`} className="hover:underline">{p.store_name}</Link> : p.store_name}{p.store_id === null ? <span className="ml-1 text-xs text-muted-foreground">(deleted)</span> : null}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(p.paid_on)}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDate(p.period_start)} – {formatDate(p.period_end)}
                      </TableCell>
                      <TableCell className="text-xs">
                        {METHOD_LABEL[p.method] ?? p.method}
                        {p.reference ? <span className="block text-muted-foreground">{p.reference}</span> : null}
                      </TableCell>
                      <TableCell className={`text-right font-semibold ${p.voided_at ? "line-through" : ""}`}>
                        {formatCurrency(Number(p.amount))}
                      </TableCell>
                      <TableCell>
                        {!p.voided_at ? <VoidPaymentButton paymentId={p.id} receipt={p.receipt_number} /> : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              No payments recorded yet. Use &quot;Record payment&quot; in a store&apos;s row menu on the Stores page.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
