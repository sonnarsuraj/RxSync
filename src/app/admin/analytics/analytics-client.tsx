"use client";

import { useState, useMemo } from "react";
import {
  IndianRupee,
  TrendingUp,
  Users,
  Store as StoreIcon,
  Search,
  BarChart3,
  Sparkles,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { formatCurrency } from "@/lib/utils";

type ActivityTier = "active" | "slow" | "inactive";

type StoreAnalyticsData = {
  id: number;
  name: string;
  phone: string | null;
  plan: string;
  subscription_status: string;
  is_active: boolean;
  created_at: string;
  trial_ends_at: string | null;
  salesLast7Days: number;
  totalGMV: number;
  tier: ActivityTier;
};

const TIER_META: Record<
  ActivityTier,
  { label: string; dot: string; badge: "success" | "warning" | "destructive" }
> = {
  active: { label: "Active", dot: "bg-emerald-500", badge: "success" },
  slow: { label: "Slow Activity", dot: "bg-amber-500", badge: "warning" },
  inactive: { label: "Inactive", dot: "bg-destructive", badge: "destructive" },
};

export function AnalyticsClient({
  stores,
  mrr,
  arr,
  totalGMV,
  conversionRate,
  tierCounts,
  totalStores,
  trialStores,
  proStores,
  freeStores,
}: {
  stores: StoreAnalyticsData[];
  mrr: number;
  arr: number;
  totalGMV: number;
  conversionRate: number;
  tierCounts: { active: number; slow: number; inactive: number };
  totalStores: number;
  trialStores: number;
  proStores: number;
  freeStores: number;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const filteredStores = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return stores.filter((s) => {
      if (statusFilter === "needs_nudge" && s.tier === "active") return false;
      if (statusFilter === "pro" && s.plan !== "pro") return false;
      if (statusFilter === "trial" && s.subscription_status !== "trial") return false;
      if (statusFilter === "active_only" && s.tier !== "active") return false;

      if (q) {
        return s.name.toLowerCase().includes(q) || (s.phone?.includes(q) ?? false);
      }
      return true;
    });
  }, [stores, searchQuery, statusFilter]);

  const maxSales = useMemo(() => Math.max(1, ...stores.map((s) => s.salesLast7Days)), [stores]);

  return (
    <div className="flex flex-col gap-6">
      {/* SaaS Key Performance Cards - Standard Theme Alignment */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Platform GMV</p>
              <p className="text-2xl font-bold font-heading">{formatCurrency(totalGMV)}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Total billing processed</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <BarChart3 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Monthly Recurring Revenue</p>
              <p className="text-2xl font-bold font-heading">{formatCurrency(mrr)}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">ARR: {formatCurrency(arr)}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <IndianRupee className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Trial → Pro Conversion</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-bold font-heading">{conversionRate}%</span>
                <span className="text-xs text-muted-foreground">({proStores} Pro)</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">{trialStores} currently trialing</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Store Health (7d)</p>
              <div className="flex items-center gap-3 mt-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {tierCounts.active} Active
                </span>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  {tierCounts.slow} Slow
                </span>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                  <span className="h-2 w-2 rounded-full bg-destructive" />
                  {tierCounts.inactive} Inactive
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">Across {totalStores} total store accounts</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <StoreIcon className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Trial Conversion Funnel - Clean Theme Cards */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" />
            Trial Conversion Funnel
          </CardTitle>
          <Badge variant="outline" className="text-xs font-mono">
            {totalStores} Registered Stores
          </Badge>
        </CardHeader>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Stage 1: Registered Stores */}
            <div className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  1
                </span>
                <Badge variant="outline" className="text-[10px]">
                  100% Total
                </Badge>
              </div>
              <div>
                <p className="text-2xl font-bold font-heading">{totalStores}</p>
                <p className="text-xs font-semibold text-foreground mt-0.5">Total Signups</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Pharmacy store accounts</p>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: "100%" }} />
              </div>
            </div>

            {/* Stage 2: Active Free Trials */}
            <div className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500/10 text-xs font-bold text-amber-600">
                  2
                </span>
                <Badge variant="outline" className="text-[10px]">
                  {totalStores > 0 ? Math.round((trialStores / totalStores) * 100) : 0}% Active
                </Badge>
              </div>
              <div>
                <p className="text-2xl font-bold font-heading">{trialStores}</p>
                <p className="text-xs font-semibold text-foreground mt-0.5">Currently Trialing</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{freeStores} stores past trial on Free tier</p>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full"
                  style={{ width: `${totalStores > 0 ? (trialStores / totalStores) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Stage 3: Converted Pro Accounts */}
            <div className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/10 text-xs font-bold text-emerald-600">
                  3
                </span>
                <Badge variant="outline" className="text-[10px]">
                  {conversionRate}% Rate
                </Badge>
              </div>
              <div>
                <p className="text-2xl font-bold font-heading">{proStores}</p>
                <p className="text-xs font-semibold text-foreground mt-0.5">Converted to Pro</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Paying Pro subscription</p>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full"
                  style={{ width: `${totalStores > 0 ? (proStores / totalStores) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground border">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
              <span>
                <strong className="text-foreground">{freeStores} stores</strong> have completed their trial and are currently on the Free tier.
              </span>
            </span>
            <Badge variant="outline" className="bg-background text-[11px] shrink-0">
              {conversionRate}% Conversion
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Store Activity Table & Nudge Center */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <StoreIcon className="h-4 w-4 text-primary" />
            Store Activity — last 7 days ({filteredStores.length} stores)
          </CardTitle>
        </CardHeader>
        <div className="p-4 border-b">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search store by name or phone number..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-10 text-sm bg-muted/30 focus:bg-background"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {[
                ["all", "All Stores"],
                ["needs_nudge", "Needs Nudge"],
                ["active_only", "Active (7d)"],
                ["trial", "Free Trial"],
                ["pro", "Pro Plan"],
              ].map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  variant={statusFilter === key ? "default" : "outline"}
                  size="sm"
                  onClick={() => setStatusFilter(key)}
                  className="h-8 text-xs shrink-0"
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Store & Contact</TableHead>
                <TableHead>Activity Status</TableHead>
                <TableHead>Current Plan</TableHead>
                <TableHead className="text-right">Sales (7d)</TableHead>
                <TableHead className="text-right">Total GMV</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredStores.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                    No stores match your search query or filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredStores.map((s) => {
                  const meta = TIER_META[s.tier];
                  const message = `Namaste! This is the RxSync Support Team. We noticed ${s.name} hasn't been active recently — is everything working okay, or can we help you set up your POS billing or upload your inventory CSV? Just reply here.`;

                  return (
                    <TableRow key={s.id} className="hover:bg-muted/40 transition-colors">
                      <TableCell className="text-xs font-medium">
                        <div>{s.name}</div>
                        {s.phone ? (
                          <div className="text-[11px] text-muted-foreground font-normal">{s.phone}</div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant={meta.badge} className="text-[10px] gap-1.5 font-normal">
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                          {meta.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="capitalize">{s.plan}</span>
                        {s.subscription_status === "trial" ? (
                          <span className="ml-1 text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-1 py-0.5 rounded border border-amber-500/30">
                            Trial
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono font-medium">
                        {s.salesLast7Days}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium font-mono">
                        {formatCurrency(s.totalGMV)}
                      </TableCell>
                      <TableCell className="text-right">
                        {s.tier !== "active" && s.phone ? (
                          <WhatsAppShareButton
                            message={message}
                            defaultPhone={s.phone}
                            label="Send Help"
                            size="sm"
                          />
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )}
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
