"use client";

import { useState, useMemo, useEffect } from "react";
import {
  Search,
  Pill,
  Building2,
  Package,
  Tag,
  X,
  Filter,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

export type MedicineRecord = {
  id: number;
  name: string;
  generic_name: string | null;
  company: string | null;
  category: string | null;
  hsn_code: string | null;
  gst_percent: number;
  pack_size: number;
  unit_label: string;
  selling_price: number;
  barcode: string | null;
  stores: { name: string } | null;
};

export function CatalogClient({
  medicines,
  totalSKUs,
  isTruncated,
  tableRowLimit,
}: {
  medicines: MedicineRecord[];
  totalSKUs: number;
  isTruncated: boolean;
  tableRowLimit: number;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGst, setSelectedGst] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const categories = useMemo(() => {
    const set = new Set<string>();
    medicines.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return Array.from(set).sort();
  }, [medicines]);

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return medicines.filter((m) => {
      // GST Filter
      if (selectedGst !== "all" && String(m.gst_percent) !== selectedGst) {
        return false;
      }

      // Category Filter
      if (selectedCategory !== "all" && m.category !== selectedCategory) {
        return false;
      }

      // Global Text Search matching name, generic, company, hsn, category, barcode, store
      if (q) {
        const nameMatch = m.name.toLowerCase().includes(q);
        const genericMatch = m.generic_name?.toLowerCase().includes(q) ?? false;
        const companyMatch = m.company?.toLowerCase().includes(q) ?? false;
        const categoryMatch = m.category?.toLowerCase().includes(q) ?? false;
        const hsnMatch = m.hsn_code?.toLowerCase().includes(q) ?? false;
        const barcodeMatch = m.barcode?.toLowerCase().includes(q) ?? false;
        const storeMatch = m.stores?.name.toLowerCase().includes(q) ?? false;
        return nameMatch || genericMatch || companyMatch || categoryMatch || hsnMatch || barcodeMatch || storeMatch;
      }

      return true;
    });
  }, [medicines, searchQuery, selectedGst, selectedCategory]);

  // Reset to Page 1 whenever search query or filters change. Deferred past a
  // microtask boundary, not called synchronously in the effect body — same
  // react-hooks/set-state-in-effect fix already established elsewhere in
  // this codebase (see billing-client.tsx's CartNumberInput).
  useEffect(() => {
    queueMicrotask(() => setCurrentPage(1));
  }, [searchQuery, selectedGst, selectedCategory, pageSize]);

  const totalItems = filteredMedicines.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const paginatedMedicines = useMemo(() => {
    return filteredMedicines.slice(startIndex, endIndex);
  }, [filteredMedicines, startIndex, endIndex]);

  const uniqueCompanies = useMemo(() => new Set(medicines.map((m) => m.company).filter(Boolean)).size, [medicines]);
  const uniqueCategories = useMemo(() => new Set(medicines.map((m) => m.category).filter(Boolean)).size, [medicines]);
  const gst0Count = useMemo(() => medicines.filter((m) => Number(m.gst_percent) === 0).length, [medicines]);
  const gst5Count = useMemo(() => medicines.filter((m) => Number(m.gst_percent) === 5).length, [medicines]);
  const gst18Count = useMemo(() => medicines.filter((m) => Number(m.gst_percent) === 18).length, [medicines]);

  const isFiltering = searchQuery.trim() !== "" || selectedGst !== "all" || selectedCategory !== "all";

  // Generate page numbers array for pagination bar
  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const delta = 2;
    for (let i = Math.max(1, safePage - delta); i <= Math.min(totalPages, safePage + delta); i++) {
      pages.push(i);
    }
    return pages;
  }, [safePage, totalPages]);

  return (
    <div className="flex flex-col gap-6">
      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Master SKUs</p>
              <p className="text-2xl font-bold font-heading">{totalSKUs}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Pill className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Pharma Manufacturers</p>
              <p className="text-2xl font-bold font-heading">{uniqueCompanies}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <Building2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Therapeutic Categories</p>
              <p className="text-2xl font-bold font-heading">{uniqueCategories}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-500/10 text-purple-600 flex items-center justify-center">
              <Package className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">GST Slabs (0% / 5% / 18%)</p>
              <p className="text-2xl font-bold font-heading">{gst0Count} / {gst5Count} / {gst18Count}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <Tag className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Global Medicine Search & Controls */}
      <Card>
        <CardHeader className="border-b pb-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Global Search by medicine name, generic salt, brand, HSN code, category, or store tenant..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-9 h-11 text-sm bg-muted/30 focus:bg-background transition-colors"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 shrink-0">
                <span className="px-2 text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <Filter className="h-3 w-3" /> GST:
                </span>
                {["all", "0", "5", "18"].map((gst) => (
                  <button
                    key={gst}
                    type="button"
                    onClick={() => setSelectedGst(gst)}
                    className={
                      selectedGst === gst
                        ? "rounded-md bg-background px-2.5 py-1 text-xs font-bold shadow-sm"
                        : "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    }
                  >
                    {gst === "all" ? "All" : `${gst}%`}
                  </button>
                ))}
              </div>

              {categories.length > 0 ? (
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="h-9 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground shrink-0 cursor-pointer"
                >
                  <option value="all">All Categories ({categories.length})</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              ) : null}

              {isFiltering ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedGst("all");
                    setSelectedCategory("all");
                  }}
                  className="h-9 text-xs text-destructive hover:bg-destructive/10 shrink-0"
                >
                  Reset
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-4 py-2.5 bg-muted/20 border-b text-xs text-muted-foreground">
            <div className="font-semibold">
              {totalItems > 0 ? (
                <span>
                  Showing {startIndex + 1}–{endIndex} of {totalItems} SKUs
                  {isFiltering ? ` (filtered from ${totalSKUs} total master records)` : ""}
                </span>
              ) : (
                <span>No matching SKUs found</span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-muted-foreground">Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-7 rounded border border-border bg-background px-2 text-xs font-medium text-foreground cursor-pointer"
              >
                {[15, 25, 50, 100, 250].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Medicine Name & Generic Salt</TableHead>
                <TableHead>Manufacturer / Brand</TableHead>
                <TableHead>Therapeutic Category</TableHead>
                <TableHead>HSN Code</TableHead>
                <TableHead>GST Slab</TableHead>
                <TableHead className="text-right">Selling Price</TableHead>
                <TableHead>Store Tenant</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedMedicines.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-36 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2 py-4">
                      <Search className="h-8 w-8 text-muted-foreground/50" />
                      <p className="font-semibold text-sm">No medicines match your search criteria</p>
                      <p className="text-xs">Try searching for generic salt (e.g. Paracetamol, Metformin) or clear filters.</p>
                      {isFiltering ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSearchQuery("");
                            setSelectedGst("all");
                            setSelectedCategory("all");
                          }}
                          className="mt-2 text-xs"
                        >
                          Clear Filters
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                paginatedMedicines.map((m) => (
                  <TableRow key={m.id} className="hover:bg-muted/40 transition-colors">
                    <TableCell className="font-semibold text-xs">
                      <div className="flex items-center gap-2">
                        <span>{m.name}</span>
                        {m.barcode ? (
                          <span className="font-mono text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                            {m.barcode}
                          </span>
                        ) : null}
                      </div>
                      {m.generic_name && (
                        <div className="text-[11px] text-muted-foreground font-normal">{m.generic_name}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{m.company || "—"}</TableCell>
                    <TableCell className="text-xs">
                      {m.category ? <Badge variant="outline" className="text-[10px]">{m.category}</Badge> : "—"}
                    </TableCell>
                    <TableCell className="text-xs font-mono">{m.hsn_code || "—"}</TableCell>
                    <TableCell className="text-xs font-medium">{m.gst_percent}%</TableCell>
                    <TableCell className="text-right font-medium text-xs">
                      {formatCurrency(m.selling_price)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{m.stores?.name || "Global"}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {/* Smart Pagination Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 py-3 border-t bg-card text-xs">
            <span className="text-muted-foreground">
              Page <span className="font-bold text-foreground">{safePage}</span> of{" "}
              <span className="font-bold text-foreground">{totalPages}</span> ({totalItems} total items)
            </span>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setCurrentPage(1)}
                disabled={safePage === 1}
                title="First Page"
                className="h-8 w-8"
              >
                <ChevronsLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                title="Previous Page"
                className="h-8 w-8"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <div className="flex items-center gap-1 px-1">
                {pageNumbers.map((p) => (
                  <Button
                    key={p}
                    type="button"
                    variant={p === safePage ? "default" : "outline"}
                    size="sm"
                    onClick={() => setCurrentPage(p)}
                    className="h-8 w-8 text-xs font-semibold"
                  >
                    {p}
                  </Button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                title="Next Page"
                className="h-8 w-8"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setCurrentPage(totalPages)}
                disabled={safePage >= totalPages}
                title="Last Page"
                className="h-8 w-8"
              >
                <ChevronsRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
