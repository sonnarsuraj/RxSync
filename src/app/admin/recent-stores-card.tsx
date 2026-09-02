"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Store, Search, Filter } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StoreRowActions } from "./store-row-actions";
import { ImpersonateButton } from "./stores/impersonate-button";
import type { AdminStore } from "./store-list-client";

export function RecentStoresCard({ stores }: { stores: AdminStore[] }) {
  const [search, setSearch] = useState("");
  const [filterPlan, setFilterPlan] = useState<"all" | "pro" | "trial" | "free">("all");

  const filteredStores = useMemo(() => {
    return stores.filter((s) => {
      // Plan filter
      if (filterPlan === "pro" && s.plan !== "pro") return false;
      if (filterPlan === "free" && (s.plan !== "free" || s.subscription_status === "trial")) return false;
      if (filterPlan === "trial" && s.subscription_status !== "trial") return false;

      // Text search
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        (s.owner_name && s.owner_name.toLowerCase().includes(q)) ||
        (s.owner_email && s.owner_email.toLowerCase().includes(q)) ||
        (s.phone && s.phone.includes(q))
      );
    });
  }, [stores, search, filterPlan]);

  const displayedStores = filteredStores.slice(0, 5);

  return (
    <Card className="border-border/80 shadow-xs flex flex-col justify-between h-full">
      <div>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-border/40">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Store className="h-4 w-4 text-primary" />
              Pharmacy Workspaces
            </CardTitle>
            <CardDescription className="text-xs">
              Quick search, impersonate, and manage pharmacy tenants
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm" render={<Link href="/admin/stores" />} nativeButton={false} className="text-xs text-primary font-semibold hover:bg-primary/5 self-start sm:self-auto">
            View All ({stores.length}) &rarr;
          </Button>
        </CardHeader>

        {/* Quick Search & Filter Toolbar */}
        <div className="p-3 border-b border-border/40 bg-muted/20 flex flex-col sm:flex-row items-center gap-2">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by store name, owner, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 pl-8 text-xs bg-background"
            />
          </div>
          <div className="flex items-center gap-1 w-full sm:w-auto shrink-0 overflow-x-auto">
            {(["all", "pro", "trial", "free"] as const).map((plan) => (
              <button
                key={plan}
                type="button"
                onClick={() => setFilterPlan(plan)}
                className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors capitalize ${
                  filterPlan === plan
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "bg-background text-muted-foreground hover:text-foreground border border-border/60"
                }`}
              >
                {plan}
              </button>
            ))}
          </div>
        </div>

        <CardContent className="p-0">
          {displayedStores.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground italic">
              {search ? `No pharmacy stores match "${search}"` : "No pharmacy stores registered yet."}
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {displayedStores.map((store) => (
                <div key={store.id} className="flex items-center justify-between p-3.5 hover:bg-muted/30 transition-colors">
                  <div className="min-w-0 flex-1 pr-3">
                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      <p className="font-bold text-sm text-foreground truncate">{store.name}</p>
                      <Badge variant={store.plan === "pro" ? "success" : "secondary"} className="text-[10px] uppercase font-bold shrink-0">
                        {store.plan}
                      </Badge>
                      <Badge 
                        variant={
                          store.subscription_status === "active" || store.subscription_status === "trial" 
                            ? "outline" 
                            : "destructive"
                        } 
                        className="text-[10px] capitalize shrink-0"
                      >
                        {store.subscription_status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">
                      Owner: <strong className="text-foreground">{store.owner_name || "Unassigned"}</strong> {store.owner_email ? `(${store.owner_email})` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <ImpersonateButton storeId={String(store.id)} />
                    <StoreRowActions store={store} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </div>

      <div className="border-t border-border/40 p-3 bg-muted/20 rounded-b-xl flex items-center justify-between text-xs text-muted-foreground">
        <span>Showing {displayedStores.length} of {filteredStores.length} matching pharmacies</span>
        <Link href="/admin/stores" className="text-primary font-semibold hover:underline">
          Open Full Store Directory
        </Link>
      </div>
    </Card>
  );
}
