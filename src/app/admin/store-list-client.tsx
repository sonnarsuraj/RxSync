"use client";

import Link from "next/link";
import { useState, useEffect, useMemo } from "react";
import { 
  Building2, 
  Search, 
  Store, 
  MapPin, 
  Phone, 
  FileText, 
  Calendar, 
  CalendarClock, 
  Activity, 
  CreditCard, 
  ShoppingCart, 
  Pill, 
  Users,
  User,
  Mail,
  MessageCircle,
  ExternalLink
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { StoreRowActions } from "./store-row-actions";
import { AddStoreForm } from "./add-store-form";
import { ImpersonateButton } from "./stores/impersonate-button";
import { ExtendTrialDialog } from "./extend-trial-dialog";
import { WhatsAppShareButton } from "@/components/whatsapp-share-button";
import { getStoreUsageMetrics, bulkUpdatePlan, bulkUpdateStatus } from "@/lib/actions/admin";
import { usePagination } from "@/hooks/use-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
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
  plan_term?: string | null;
  subscription_status: string;
  is_active: boolean;
  created_at: string;
  gstin: string | null;
  phone: string | null;
  address: string | null;
  trial_ends_at: string | null;
  paid_until?: string | null;
  closed_at?: string | null;
  owner_name?: string | null;
  owner_email?: string | null;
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
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedStore, setSelectedStore] = useState<AdminStore | null>(null);
  const [metrics, setMetrics] = useState<{salesLast7Days: number, totalMedicines: number, totalCustomers: number} | null>(null);
  const [extendTrialOpen, setExtendTrialOpen] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);

  // Bulk selection
  const [selectedStoreIds, setSelectedStoreIds] = useState<Set<string>>(new Set());
  const [isBulkPending, setIsBulkPending] = useState(false);
  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);

  const handleSelectAll = (checked: boolean) => {
    setSelectedStoreIds((prev) => {
      const next = new Set(prev);
      for (const store of pagedStores) {
        if (checked) next.add(store.id);
        else next.delete(store.id);
      }
      return next;
    });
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

  const filteredStores = useMemo(() => {
    return initialStores.filter((store) => {
      // 1. Plan Filter
      if (planFilter !== "all" && store.plan !== planFilter) return false;

      // 2. Status Filter
      if (statusFilter === "active" && (!store.is_active || store.subscription_status === "suspended")) return false;
      if (statusFilter === "trial" && store.subscription_status !== "trial") return false;
      if (statusFilter === "suspended" && (store.is_active && store.subscription_status !== "suspended")) return false;
      
      // 3. Search Filter
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        store.name?.toLowerCase().includes(q) ||
        store.phone?.toLowerCase().includes(q) ||
        store.gstin?.toLowerCase().includes(q) ||
        store.owner_name?.toLowerCase().includes(q) ||
        store.owner_email?.toLowerCase().includes(q)
      );
    });
  }, [initialStores, planFilter, statusFilter, search]);

  const {
    page,
    setPage,
    totalPages,
    totalItems,
    pageItems: pagedStores,
  } = usePagination(filteredStores, 25, `${search}|${planFilter}|${statusFilter}`);

  return (
    <>
      {/* Search and Filter Toolbar */}
      <div className="flex flex-col gap-3 p-4 border-b border-border/50 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search stores by pharmacy name, owner, email, phone, or GSTIN..."
            className="pl-9 bg-background text-xs sm:text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <Select value={planFilter} onValueChange={(val) => setPlanFilter(val || "all")}>
            <SelectTrigger className="w-[140px] bg-background text-xs">
              <SelectValue placeholder="All Tiers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Plans</SelectItem>
              <SelectItem value="pro">Pro Plan</SelectItem>
              <SelectItem value="free">Free Plan</SelectItem>
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val || "all")}>
            <SelectTrigger className="w-[140px] bg-background text-xs">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active Only</SelectItem>
              <SelectItem value="trial">Trial Only</SelectItem>
              <SelectItem value="suspended">Suspended Only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Bulk Operations Toolbar */}
      {selectedStoreIds.size > 0 && (
        <div className="bg-primary/5 border-b border-border/50 p-3 flex flex-wrap items-center justify-between gap-2 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">{selectedStoreIds.size} stores selected</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={isBulkPending} onClick={() => handleBulkPlan("free")}>
              Set Free Plan
            </Button>
            <Button size="sm" variant="outline" disabled={isBulkPending} onClick={() => handleBulkPlan("pro")}>
              Set Pro Plan
            </Button>
            <Button size="sm" variant="outline" className="text-destructive border-destructive/30" disabled={isBulkPending} onClick={() => setConfirmSuspendOpen(true)}>
              Suspend Selected
            </Button>
            <Button size="sm" variant="default" disabled={isBulkPending} onClick={() => handleBulkStatus(true)}>
              Activate Selected
            </Button>
          </div>
        </div>
      )}

      {/* Suspend Confirmation Dialog */}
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

      {/* Main Stores Table */}
      <div className="px-0 overflow-x-auto">
        {filteredStores.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="w-[50px] pl-4">
                  <Checkbox
                    checked={pagedStores.length > 0 && pagedStores.every((s) => selectedStoreIds.has(s.id))}
                    onCheckedChange={(checked) => handleSelectAll(checked as boolean)}
                  />
                </TableHead>
                <TableHead className="md:w-[320px]">Pharmacy & Owner</TableHead>
                <TableHead className="hidden w-[180px] md:table-cell">Contact & Phone</TableHead>
                <TableHead className="hidden w-[100px] md:table-cell">Tier</TableHead>
                <TableHead className="hidden w-[150px] md:table-cell">Status</TableHead>
                <TableHead className="hidden text-right md:table-cell">Registered</TableHead>
                <TableHead className="w-[120px] text-right pr-4">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedStores.map((store) => (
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

                  {/* Pharmacy Name & Owner Email Subtitle */}
                  <TableCell className="font-medium">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Store className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link href={`/admin/stores/${store.id}`} onClick={(e) => e.stopPropagation()} className="block font-bold text-sm text-foreground truncate hover:underline">{store.name}</Link>
                        <p className="text-xs text-muted-foreground truncate">
                          <strong className="text-foreground/90">{store.owner_name || "Owner Unassigned"}</strong>
                          {store.owner_email ? <span className="text-muted-foreground/80"> ({store.owner_email})</span> : ""}
                        </p>
                        {/* Phones show the plan and status here instead of in their own columns */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 md:hidden">
                          <Badge variant={store.plan === "pro" ? "success" : "secondary"} className="text-[10px] font-bold uppercase">
                            {store.plan}
                          </Badge>
                          <span className="flex items-center gap-1.5 text-xs font-semibold capitalize">
                            <span className={`h-2 w-2 rounded-full ${getStatusDotClass(store)}`} />
                            {store.subscription_status.replace(/_/g, " ")}
                          </span>
                          {trialCountdownLabel(store) ? (
                            <Badge variant={trialCountdownLabel(store) === "trial expired" ? "destructive" : "warning"} className="text-[10px]">
                              {trialCountdownLabel(store)}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </TableCell>

                  {/* Contact Phone & GSTIN */}
                  <TableCell className="hidden md:table-cell">
                    {store.phone ? (
                      <div className="flex items-center gap-1.5 text-xs text-foreground">
                        <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                        <span className="font-mono">{store.phone}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground/60 italic">No phone</span>
                    )}
                    {store.gstin ? (
                      <p className="text-[10px] text-muted-foreground font-mono mt-0.5 uppercase truncate">
                        GST: {store.gstin}
                      </p>
                    ) : null}
                  </TableCell>

                  {/* Plan Badge */}
                  <TableCell className="hidden md:table-cell">
                    <Badge variant={store.plan === "pro" ? "success" : "secondary"} className="uppercase text-[10px] font-bold">
                      {store.plan}
                    </Badge>
                    {store.plan === "pro" && store.plan_term ? (
                      <Badge variant="outline" className="ml-1.5 text-[10px] font-bold">
                        {store.plan_term === "6m" ? "6 mo" : "12 mo"}
                      </Badge>
                    ) : null}
                  </TableCell>

                  {/* Subscription Status */}
                  <TableCell className="hidden md:table-cell">
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className={`h-2.5 w-2.5 rounded-full shrink-0 ${getStatusDotClass(store)}`} />
                      <span className="capitalize text-xs font-semibold text-foreground">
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

                  {/* Registered Date */}
                  <TableCell className="hidden text-right text-xs text-muted-foreground md:table-cell">
                    {formatDate(store.created_at)}
                  </TableCell>

                  {/* Action Buttons */}
                  <TableCell onClick={(e) => e.stopPropagation()} className="pr-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <ImpersonateButton storeId={store.id} />
                      <StoreRowActions store={store} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        {filteredStores.length > 0 ? (
          <PaginationBar
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={25}
            onPageChange={setPage}
            itemLabel="stores"
            className="justify-end border-t border-border/50 px-4 py-2"
          />
        ) : null}
        {filteredStores.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
              <Building2 className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              {search || planFilter !== "all" || statusFilter !== "all"
                ? "No stores matched your selected filters." 
                : t("noStoresYet")}
            </p>
            {!(search || planFilter !== "all" || statusFilter !== "all") && <AddStoreForm />}
          </div>
        ) : null}
      </div>

      {/* Store Detail Side Sheet */}
      <Sheet open={!!selectedStore} onOpenChange={(open) => {
        if (!open) {
          setSelectedStore(null);
          setMetrics(null);
        }
      }}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          {selectedStore && (
            <>
              <SheetHeader className="mb-5 border-b pb-4">
                <SheetTitle className="flex items-center gap-2.5 text-lg font-bold">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Store className="h-5 w-5" />
                  </div>
                  {selectedStore.name}
                </SheetTitle>
                <SheetDescription className="text-xs">
                  Workspace ID: #{selectedStore.id} · Registered {formatDate(selectedStore.created_at)}
                </SheetDescription>
              </SheetHeader>
              
              <div className="space-y-5 px-1 pb-4 text-xs">
                {/* Owner Information Box */}
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground text-xs flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-primary" /> Store Owner
                    </span>
                    <Badge variant="outline" className="bg-background text-[10px] capitalize">Owner Account</Badge>
                  </div>
                  <p className="font-bold text-sm text-foreground">{selectedStore.owner_name || "Unassigned"}</p>
                  {selectedStore.owner_email && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Mail className="h-3.5 w-3.5 text-muted-foreground/80 shrink-0" />
                      <span className="font-mono text-xs text-foreground/90">{selectedStore.owner_email}</span>
                    </div>
                  )}
                </div>

                {/* Subscription & Tier Info */}
                <div>
                  <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5 text-primary" /> Subscription & Tier
                  </h4>
                  <div className="grid grid-cols-2 gap-3 bg-card p-4 rounded-xl border border-border/70 shadow-2xs">
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] text-muted-foreground">Current Tier</span>
                      <Badge variant={selectedStore.plan === "pro" ? "success" : "secondary"} className="capitalize w-fit px-2.5">
                        {selectedStore.plan} Plan
                      </Badge>
                      {selectedStore.plan === "pro" && selectedStore.plan_term ? (
                        <span className="text-[11px] text-muted-foreground">
                          {selectedStore.plan_term === "6m" ? "6-month package · no staff logins" : "12-month package · staff logins"}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] text-muted-foreground">Access Status</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`h-2.5 w-2.5 rounded-full ${getStatusDotClass(selectedStore)}`} />
                        <span className="capitalize font-bold text-foreground">
                          {selectedStore.subscription_status.replace(/_/g, " ")}
                        </span>
                      </div>
                    </div>
                    {selectedStore.subscription_status === "trial" || selectedStore.trial_ends_at ? (
                      <div className="col-span-2 pt-2 border-t border-border/50 flex items-center justify-between gap-2 mt-1">
                        <div>
                          <span className="text-[11px] text-muted-foreground">Trial Period</span>
                          <p className="font-semibold text-foreground">
                            {selectedStore.trial_ends_at ? (
                              trialCountdownLabel(selectedStore) === "trial expired" ? (
                                <span className="text-destructive font-bold">Expired ({formatDate(selectedStore.trial_ends_at)})</span>
                              ) : (
                                `Ends ${formatDate(selectedStore.trial_ends_at)} (${trialCountdownLabel(selectedStore)})`
                              )
                            ) : (
                              "No trial set"
                            )}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setExtendTrialOpen(true)}>
                          Extend Trial
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Store Metrics Snapshot */}
                <div>
                  <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-primary" /> Workspace Metrics
                  </h4>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="flex flex-col gap-1 p-2.5 rounded-lg bg-card border border-border/60">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
                        <ShoppingCart className="h-3 w-3" /> Sales (7d)
                      </span>
                      <p className="text-base font-extrabold text-foreground">{metrics ? metrics.salesLast7Days : "..."}</p>
                    </div>
                    <div className="flex flex-col gap-1 p-2.5 rounded-lg bg-card border border-border/60">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
                        <Pill className="h-3 w-3" /> Catalog
                      </span>
                      <p className="text-base font-extrabold text-foreground">{metrics ? metrics.totalMedicines : "..."}</p>
                    </div>
                    <div className="flex flex-col gap-1 p-2.5 rounded-lg bg-card border border-border/60">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1">
                        <Users className="h-3 w-3" /> Customers
                      </span>
                      <p className="text-base font-extrabold text-foreground">{metrics ? metrics.totalCustomers : "..."}</p>
                    </div>
                  </div>
                </div>

                {/* Contact & Location Details */}
                <div>
                  <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-primary" /> Store Contact
                  </h4>
                  <div className="space-y-2 rounded-xl border border-border/60 bg-card p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5" /> Phone Number
                      </span>
                      <span className="font-mono font-bold text-foreground">{selectedStore.phone || "Not set"}</span>
                    </div>
                    <div className="flex items-center justify-between border-t border-border/40 pt-2">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" /> GSTIN Number
                      </span>
                      <span className="font-mono font-bold text-foreground">{selectedStore.gstin || "Not set"}</span>
                    </div>
                    <div className="border-t border-border/40 pt-2">
                      <span className="text-muted-foreground flex items-center gap-1.5 mb-1">
                        <MapPin className="h-3.5 w-3.5" /> Address
                      </span>
                      <p className="font-medium text-foreground leading-relaxed">{selectedStore.address || "Not set"}</p>
                    </div>
                  </div>
                </div>
                
                <Separator />
                
                {/* Impersonate & Actions */}
                <div className="flex items-center justify-between gap-2 pt-2">
                  <ImpersonateButton storeId={selectedStore.id} />
                  <StoreRowActions store={selectedStore} />
                </div>
                <Link
                  href={`/admin/stores/${selectedStore.id}`}
                  className="block rounded-lg border border-border py-2 text-center text-sm font-semibold hover:bg-muted"
                >
                  Open full store page →
                </Link>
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
