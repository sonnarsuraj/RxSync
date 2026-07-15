"use client";

import { useState } from "react";
import { Building2, Search, Store } from "lucide-react";
import { useTranslations } from "next-intl";
import { StoreRowActions } from "./store-row-actions";
import { AddStoreForm } from "./add-store-form";
import { Badge } from "@/components/ui/badge";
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
};

export function StoreListClient({ initialStores }: { initialStores: AdminStore[] }) {
  const t = useTranslations("Admin");
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [selectedStore, setSelectedStore] = useState<AdminStore | null>(null);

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
          <Select value={planFilter} onValueChange={setPlanFilter}>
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

      <div className="px-0">
        {filteredStores.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[300px] pl-4">{t("columnName")}</TableHead>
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
                  onClick={() => setSelectedStore(store)}
                >
                  <TableCell className="font-medium pl-4">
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
                        className={`h-2.5 w-2.5 rounded-full ${
                          store.is_active ? "bg-success" : "bg-destructive"
                        }`}
                      />
                      <span className="capitalize text-muted-foreground">
                        {store.subscription_status.replace(/_/g, " ")}
                      </span>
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

      <Sheet open={!!selectedStore} onOpenChange={(open) => !open && setSelectedStore(null)}>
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
              
              <div className="space-y-6">
                <div>
                  <h4 className="text-sm font-medium text-foreground mb-3">Subscription Details</h4>
                  <div className="grid grid-cols-2 gap-4 bg-muted/30 p-4 rounded-lg border border-border">
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Plan</p>
                      <Badge variant={selectedStore.plan === "pro" ? "default" : "secondary"} className="capitalize">
                        {selectedStore.plan}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Status</p>
                      <div className="flex items-center gap-2">
                        <div
                          className={`h-2.5 w-2.5 rounded-full ${
                            selectedStore.is_active ? "bg-success" : "bg-destructive"
                          }`}
                        />
                        <span className="capitalize text-sm font-medium">
                          {selectedStore.subscription_status.replace(/_/g, " ")}
                        </span>
                      </div>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Created At</p>
                      <p className="text-sm font-medium">{formatDate(selectedStore.created_at)}</p>
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <h4 className="text-sm font-medium text-foreground mb-3">Contact & Legal</h4>
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Phone</p>
                      <p className="text-sm font-medium">{selectedStore.phone || "Not provided"}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">GSTIN</p>
                      <p className="text-sm font-medium">{selectedStore.gstin || "Not provided"}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Address</p>
                      <p className="text-sm font-medium">{selectedStore.address || "Not provided"}</p>
                    </div>
                  </div>
                </div>
                
                <Separator />
                
                <div className="flex justify-end gap-3 pt-4">
                   <StoreRowActions store={selectedStore} />
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
