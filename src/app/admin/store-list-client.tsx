"use client";

import { useState, useEffect } from "react";
import { Building2, Search, Store, MapPin, Phone, FileText, Calendar, CalendarClock, Activity, CreditCard, ShoppingCart, Pill, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { StoreRowActions } from "./store-row-actions";
import { AddStoreForm } from "./add-store-form";
import { ImpersonateButton } from "./stores/impersonate-button";
import { ExtendTrialDialog } from "./extend-trial-dialog";
import { getStoreUsageMetrics, bulkUpdatePlan, bulkUpdateStatus } from "@/lib/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Separator } from "@/components/ui/separator";
import { formatDate } from "@/lib/utils";

export type AdminStore = {
  id: string;
  name: string;
  plan: string;
  subscription_status: string;
  is_active: boolean;
  created_at: string;
  gstin: string | null;
  phone: string | null;
  address: string | null;
  trial_ends_at: string | null;
};

function trialCountdownLabel(store: Pick<AdminStore, "subscription_status" | "trial_ends_at">): string | null {
  if (store.subscription_status !== "trial" || !store.trial_ends_at) return null;
  const msLeft = new Date(store.trial_ends_at).getTime() - Date.now();
  if (msLeft <= 0) return "trial expired";
  const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
  return `${daysLeft}d left`;
}

function getStatusDotClass(store: Pick<AdminStore, "subscription_status" | "is_active" | "trial_ends_at">): string {
  if (!store.is_active || store.subscription_status === "suspended" || store.subscription_status === "canceled") {
    return "bg-destructive";
  }
  if (store.subscription_status === "past_due") {
    return "bg-amber-500";
  }
  if (store.subscription_status === "trial") {
    if (store.trial_ends_at && new Date(store.trial_ends_at) < new Date()) {
      return "bg-destructive";
    }
    return "bg-success";
  }
  return "bg-success";
}

export function StoreListClient({ initialStores }: { initialStores: AdminStore[] }) {
  const t = useTranslations("Admin");
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [selectedStore, setSelectedStore] = useState<AdminStore | null>(null);
  const [metrics, setMetrics] = useState<{salesLast7Days: number, totalMedicines: number, totalCustomers: number} | null>(null);
  const [extendTrialOpen, setExtendTrialOpen] = useState(false);

  // Bulk selection
  const [selectedStoreIds, setSelectedStoreIds] = useState<Set<string>>(new Set());
  const [isBulkPending, setIsBulkPending] = useState(false);
  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedStoreIds(new Set(filteredStores.map(s => s.id)));
    } else {
      setSelectedStoreIds(new Set());
    }
  };

  const toggleStoreSelect = (id: string, checked: boolean) => {
    const next = new Set(selectedStoreIds);
    if (checked) next.add(id);
    else next.delete(id);
    setSelectedStoreIds(next);
  };

  const handleBulkPlan = async (plan: string) => {
    setIsBulkPending(true);
    try {
      await bulkUpdatePlan(Array.from(selectedStoreIds), plan);
      setSelectedStoreIds(new Set());
      window.location.reload();
    } catch (e) {
      console.error(e);
      toast.error("Could not update the plan for the selected stores. Please try again.");
    } finally {
      setIsBulkPending(false);
    }
  };

  const handleBulkStatus = async (isActive: boolean) => {
    setConfirmSuspendOpen(false);
    setIsBulkPending(true);
    try {
      await bulkUpdateStatus(Array.from(selectedStoreIds), isActive);
      setSelectedStoreIds(new Set());
      window.location.reload();
    } catch (e) {
      console.error(e);
      toast.error(
        isActive
          ? "Could not activate the selected stores. Please try again."
          : "Could not suspend the selected stores. Please try again.",
      );
    } finally {
      setIsBulkPending(false);
    }
  };

  useEffect(() => {
    if (selectedStore) {
      getStoreUsageMetrics(selectedStore.id)
        .then(setMetrics)
        .catch((err) => {
          console.error("Failed to load store metrics:", err);
          setMetrics({ salesLast7Days: 0, totalMedicines: 0, totalCustomers: 0 });
        });
    }
  }, [selectedStore]);

  const filteredStores = initialStores.filter((store) => {
    // 1. Plan Filter
    if (planFilter !== "all" && store.plan !== planFilter) return false;
    
    // 2. Search Filter
    if (search.trim() === "") return true;
    const q = search.toLowerCase();
    const nameMatch = store.name?.toLowerCase().includes(q) ?? false;
    const phoneMatch = store.phone?.toLowerCase().includes(q) ?? false;
    const gstMatch = store.gstin?.toLowerCase().includes(q) ?? false;
    return nameMatch || phoneMatch || gstMatch;
  });

  return (
    <>
      <div className="flex flex-col gap-4 p-4 border-b border-border/50 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search stores by name, phone, or GSTIN..."
            className="pl-9 bg-background"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={planFilter} onValueChange={(val) => setPlanFilter(val || "all")}>
            <SelectTrigger className="w-[150px] bg-background">
              <SelectValue placeholder="Filter by Plan" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Plans</SelectItem>
              <SelectItem value="free">Free Only</SelectItem>
              <SelectItem value="pro">Pro Only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {selectedStoreIds.size > 0 && (
        <div className="bg-primary/5 border-b border-border/50 p-3 flex flex-wrap items-center justify-between gap-2 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">{selectedStoreIds.size} selected</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={isBulkPending} onClick={() => handleBulkPlan("free")}>
              Set Free Plan
            </Button>
            <Button size="sm" variant="outline" disabled={isBulkPending} onClick={() => handleBulkPlan("pro")}>
              Set Pro Plan
            </Button>
            <Button size="sm" variant="outline" className="text-destructive border-destructive/30" disabled={isBulkPending} onClick={() => setConfirmSuspendOpen(true)}>
              Suspend
            </Button>
            <Button size="sm" variant="default" disabled={isBulkPending} onClick={() => handleBulkStatus(true)}>
              Activate
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={confirmSuspendOpen} onOpenChange={setConfirmSuspendOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend {selectedStoreIds.size} store{selectedStoreIds.size === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>
              This locks out every staff member at the selected store{selectedStoreIds.size === 1 ? "" : "s"} until reactivated. They won&apos;t be able to sign in or use the app.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => handleBulkStatus(false)}>
              Suspend
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="px-0">
        {filteredStores.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[50px] pl-4">
                  <Checkbox 
                    checked={filteredStores.length > 0 && selectedStoreIds.size === filteredStores.length}
                    onCheckedChange={(checked) => handleSelectAll(checked as boolean)}
                  />
                </TableHead>
                <TableHead className="w-[300px]">{t("columnName")}</TableHead>
                <TableHead>{t("columnPlan")}</TableHead>
                <TableHead>{t("columnStatus")}</TableHead>
                <TableHead className="text-right">{t("columnCreated")}</TableHead>
                <TableHead className="w-[50px] pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredStores.map((store) => (
                <TableRow 
                  key={store.id} 
                  className="cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => {
                    setSelectedStore(store);
                    setMetrics(null);
                  }}
                >
                  <TableCell className="pl-4" onClick={(e) => e.stopPropagation()}>
                    <Checkbox 
                      checked={selectedStoreIds.has(store.id)}
                      onCheckedChange={(checked) => toggleStoreSelect(store.id, checked as boolean)}
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Store className="h-4 w-4" />
                      </div>
                      <span>{store.name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={store.plan === "pro" ? "default" : "secondary"} className="capitalize">
                      {store.plan}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div
                        className={`h-2.5 w-2.5 rounded-full ${getStatusDotClass(store)}`}
                      />
                      <span className="capitalize text-muted-foreground">
                        {store.subscription_status.replace(/_/g, " ")}
                      </span>
                      {trialCountdownLabel(store) ? (
                        <Badge
                          variant={trialCountdownLabel(store) === "trial expired" ? "destructive" : "warning"}
                          className="text-[10px]"
                        >
                          {trialCountdownLabel(store)}
                        </Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {formatDate(store.created_at)}
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()} className="pr-4">
                    <StoreRowActions store={store} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
              <Building2 className="h-10 w-10 text-muted-foreground" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              {search || planFilter !== "all" 
                ? "No stores matched your filters." 
                : t("noStoresYet")}
            </p>
            {!(search || planFilter !== "all") && <AddStoreForm />}
          </div>
        )}
      </div>

      <Sheet open={!!selectedStore} onOpenChange={(open) => {
        if (!open) {
          setSelectedStore(null);
          setMetrics(null);
        }
      }}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          {selectedStore && (
            <>
              <SheetHeader className="mb-6">
                <SheetTitle className="flex items-center gap-2 text-xl">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Store className="h-4 w-4" />
                  </div>
                  {selectedStore.name}
                </SheetTitle>
                <SheetDescription>
                  Store ID: {selectedStore.id}
                </SheetDescription>
              </SheetHeader>
              
              <div className="space-y-6 px-4 pb-4">
                <div>
                  <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" />
                    Subscription Details
                  </h4>
                  <div className="grid grid-cols-2 gap-4 bg-gradient-to-br from-muted/50 to-muted/20 p-5 rounded-xl border border-border/60 shadow-sm transition-all hover:shadow-md">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        <CreditCard className="h-3.5 w-3.5" /> Plan
                      </div>
                      <Badge variant={selectedStore.plan === "pro" ? "default" : "secondary"} className="capitalize w-fit px-3 py-0.5">
                        {selectedStore.plan}
                      </Badge>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        <Activity className="h-3.5 w-3.5" /> Status
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="relative flex h-2.5 w-2.5">
                          {selectedStore.is_active && selectedStore.subscription_status === "active" && (
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
                          )}
                          <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${getStatusDotClass(selectedStore)}`}></span>
                        </span>
                        <span className="capitalize text-sm font-semibold text-foreground">
                          {selectedStore.subscription_status.replace(/_/g, " ")}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5 col-span-2 pt-2 border-t border-border/50 mt-1">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        <Calendar className="h-3.5 w-3.5" /> Created At
                      </div>
                      <p className="text-sm font-medium text-foreground">{formatDate(selectedStore.created_at)}</p>
                    </div>
                    {selectedStore.subscription_status === "trial" || selectedStore.trial_ends_at ? (
                      <div className="flex items-center justify-between gap-2 col-span-2 pt-2 border-t border-border/50 mt-1">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                            <CalendarClock className="h-3.5 w-3.5" /> Trial
                          </div>
                          <p className="text-sm font-medium text-foreground">
                            {selectedStore.trial_ends_at ? (
                              trialCountdownLabel(selectedStore) === "trial expired" ? (
                                <span className="text-destructive">Expired {formatDate(selectedStore.trial_ends_at)}</span>
                              ) : (
                                `Ends ${formatDate(selectedStore.trial_ends_at)} (${trialCountdownLabel(selectedStore)})`
                              )
                            ) : (
                              <span className="text-muted-foreground italic">No trial set</span>
                            )}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => setExtendTrialOpen(true)}>
                          Extend
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>

                <Separator className="bg-border/60" />

                <div>
                  <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" />
                    Deep Drill-Down & Usage
                  </h4>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="flex flex-col gap-2 p-3 rounded-lg bg-muted/40 border border-border/50">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase">
                        <ShoppingCart className="h-3.5 w-3.5" /> Sales (7d)
                      </div>
                      <p className="text-lg font-semibold">{metrics ? metrics.salesLast7Days : "..."}</p>
                    </div>
                    <div className="flex flex-col gap-2 p-3 rounded-lg bg-muted/40 border border-border/50">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase">
                        <Pill className="h-3.5 w-3.5" /> Catalog
                      </div>
                      <p className="text-lg font-semibold">{metrics ? metrics.totalMedicines : "..."}</p>
                    </div>
                    <div className="flex flex-col gap-2 p-3 rounded-lg bg-muted/40 border border-border/50">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase">
                        <Users className="h-3.5 w-3.5" /> Customers
                      </div>
                      <p className="text-lg font-semibold">{metrics ? metrics.totalCustomers : "..."}</p>
                    </div>
                  </div>
                </div>

                <Separator className="bg-border/60" />

                <div>
                  <h4 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" />
                    Contact & Legal
                  </h4>
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start gap-3 p-3 rounded-lg hover:bg-muted/40 transition-colors border border-transparent hover:border-border/50">
                      <div className="mt-0.5 p-2 bg-primary/5 rounded-md text-primary">
                        <Phone className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Phone</p>
                        <p className="text-sm font-medium text-foreground">{selectedStore.phone || <span className="text-muted-foreground italic">Not provided</span>}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 rounded-lg hover:bg-muted/40 transition-colors border border-transparent hover:border-border/50">
                      <div className="mt-0.5 p-2 bg-primary/5 rounded-md text-primary">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">GSTIN</p>
                        <p className="text-sm font-medium text-foreground">{selectedStore.gstin || <span className="text-muted-foreground italic">Not provided</span>}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 rounded-lg hover:bg-muted/40 transition-colors border border-transparent hover:border-border/50">
                      <div className="mt-0.5 p-2 bg-primary/5 rounded-md text-primary">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Address</p>
                        <p className="text-sm font-medium text-foreground leading-relaxed">{selectedStore.address || <span className="text-muted-foreground italic">Not provided</span>}</p>
                      </div>
                    </div>
                  </div>
                </div>
                
                <Separator className="bg-border/60" />
                
                <div className="flex justify-between items-center pt-4">
                   <ImpersonateButton storeId={selectedStore.id} />
                   <StoreRowActions store={selectedStore} />
                </div>
              </div>

              <ExtendTrialDialog
                storeId={selectedStore.id}
                storeName={selectedStore.name}
                currentTrialEndsAt={selectedStore.trial_ends_at}
                open={extendTrialOpen}
                onOpenChange={setExtendTrialOpen}
              />
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
