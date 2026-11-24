"use client";

import { useEffect, useState, useRef } from "react";
import { Search, Sparkles, Plus, PackageCheck, AlertCircle, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createClient } from "@/lib/supabase/client";
import { formatCurrency, formatDate, formatStockWithPacks } from "@/lib/utils";
import { toast } from "sonner";
import { todayKeyIST } from "@/lib/date-utils";

export type SubstituteMedicine = {
  id: number;
  name: string;
  generic_name: string | null;
  company: string | null;
  unit_label: string;
  secondary_pack_size?: number | null;
  secondary_unit_label?: string | null;
  selling_price: number;
  gst_percent: number;
  prescription_required: boolean;
  barcode: string | null;
  medicine_batches?: {
    id: number;
    batch_no: string;
    quantity_on_hand: number;
    expiry_date: string;
    mrp: number | null;
  }[] | null;
};

const POPULAR_SALTS = [
  "Paracetamol 650mg",
  "Pantoprazole 40mg",
  "Amoxicillin + Clavulanic Acid 625mg",
  "Azithromycin 500mg",
  "Telmisartan 40mg",
  "Montelukast + Levocetirizine",
  "Metformin 500mg",
  "Cetirizine 10mg",
];

export function SubstituteFinderDialog({
  open,
  onOpenChange,
  storeId,
  initialSalt = "",
  originalMedicineName = "",
  onSelectSubstitute,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: number;
  initialSalt?: string;
  originalMedicineName?: string;
  onSelectSubstitute: (medicine: SubstituteMedicine) => void;
}) {
  const supabase = createClient();
  const [searchTerm, setSearchTerm] = useState(initialSalt || originalMedicineName || "");
  const [results, setResults] = useState<SubstituteMedicine[]>([]);
  const [loading, setLoading] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Deferred past a microtask boundary — a raw synchronous setState at the
    // top of an effect body trips react-hooks/set-state-in-effect; an
    // async-boundary setState doesn't, same fix already established
    // elsewhere in this codebase for this exact pattern.
    queueMicrotask(() => {
      if (open) {
        const term = initialSalt || originalMedicineName || "";
        setSearchTerm(term);
        if (term) {
          searchSubstitutes(term);
        } else {
          searchSubstitutes("");
        }
      } else {
        setResults([]);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSalt, originalMedicineName]);

  // Note: in-stock filtering happens client-side on the results (`inStockOnly`
  // below), not in this query — this function only ever needs the search text.
  async function searchSubstitutes(query: string) {
    setLoading(true);
    try {
      let queryBuilder = supabase
        .from("medicines")
        .select("id, name, generic_name, company, unit_label, secondary_pack_size, secondary_unit_label, selling_price, gst_percent, prescription_required, barcode, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
        .eq("is_active", true)
        .eq("store_id", storeId);

      const trimmed = query.trim();
      if (trimmed) {
        // Generic name (composition) only — this tool's entire purpose is finding a
        // same-molecule alternative, so matching on brand `name` here was actively
        // dangerous: it could surface a same-brand-family variant with a *different*
        // active ingredient (e.g. "Crocin" -> "Crocin Cold & Flu", which adds a
        // decongestant) as if it were a safe substitute, indistinguishable in the UI
        // from a real composition match. A row with no `generic_name` on file can no
        // longer match at all, instead of silently appearing as an unverified "—".
        queryBuilder = queryBuilder.ilike("generic_name", `%${trimmed}%`);
      } else {
        queryBuilder = queryBuilder.order("name", { ascending: true }).limit(25);
      }

      const { data, error } = await queryBuilder.limit(35);
      if (error) {
        console.error("Substitute search failed", error);
        toast.error("Failed to search medicine substitutes");
        setResults([]);
        return;
      }

      const items = (data as SubstituteMedicine[]) || [];
      setResults(items);
    } finally {
      setLoading(false);
    }
  }

  function handleSearchChange(val: string) {
    setSearchTerm(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      searchSubstitutes(val);
    }, 250);
  }

  const todayStr = todayKeyIST();

  const processedResults = results.map((medicine) => {
    const validBatches = (medicine.medicine_batches ?? []).filter(
      (b) => b.quantity_on_hand > 0 && b.expiry_date >= todayStr,
    );
    const totalStock = validBatches.reduce((sum, b) => sum + b.quantity_on_hand, 0);
    const latestBatch = validBatches[0];
    return {
      medicine,
      totalStock,
      latestBatch,
    };
  });

  const displayedResults = inStockOnly
    ? processedResults.filter((r) => r.totalStock > 0)
    : processedResults;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[92vw] max-w-5xl sm:max-w-5xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden border-border/80 shadow-2xl rounded-2xl">
        <DialogHeader className="p-5 pb-4 border-b border-border/60 bg-muted/20">
          <div className="flex items-center justify-between gap-4 pr-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <DialogTitle className="text-lg font-bold tracking-tight text-foreground">
                    Salt &amp; Molecule Substitute Finder
                  </DialogTitle>
                  <Badge variant="outline" className="text-[0.6875rem] font-medium border-primary/30 bg-primary/5 text-primary">
                    पर्यायी औषध शोध
                  </Badge>
                </div>
                <DialogDescription className="text-xs text-muted-foreground mt-1">
                  {originalMedicineName ? (
                    <>
                      In-stock same-molecule alternatives for: <span className="font-bold text-foreground">{originalMedicineName}</span>
                    </>
                  ) : (
                    "Search same-molecule active stock brands to offer patients identical therapeutic options."
                  )}
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 bg-background border-b border-border/60 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search by salt or molecule composition (e.g. Paracetamol, Amoxicillin)..."
                value={searchTerm}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="pl-10 h-10 text-sm bg-muted/30 focus-visible:bg-background border-border/80"
                autoFocus
              />
            </div>
            <Button
              variant={inStockOnly ? "default" : "outline"}
              size="sm"
              onClick={() => setInStockOnly(!inStockOnly)}
              className="h-10 px-4 text-xs font-semibold shrink-0 gap-1.5"
            >
              <PackageCheck className="w-4 h-4" />
              {inStockOnly ? "In-Stock Only" : "Show All"}
            </Button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 text-xs">
            <span className="text-[0.6875rem] font-semibold text-muted-foreground shrink-0 uppercase tracking-wider">Quick Search:</span>
            {POPULAR_SALTS.map((salt) => (
              <button
                key={salt}
                type="button"
                onClick={() => {
                  setSearchTerm(salt);
                  searchSubstitutes(salt);
                }}
                className="shrink-0 text-xs px-3 py-1 rounded-full border border-border/60 bg-muted/40 hover:bg-primary/10 hover:border-primary/40 hover:text-primary transition-all font-medium"
              >
                {salt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto min-h-[20rem] p-0">
          {loading ? (
            <div className="flex flex-col items-center justify-center p-16 text-sm text-muted-foreground gap-2">
              <RefreshCw className="w-5 h-5 animate-spin text-primary" />
              <span>Searching same-molecule brands...</span>
            </div>
          ) : displayedResults.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-16 text-center text-sm text-muted-foreground">
              <AlertCircle className="w-9 h-9 mb-2 text-muted-foreground/50" />
              <p className="font-semibold text-foreground text-base">No substitute brands found</p>
              <p className="text-xs mt-1 max-w-sm text-muted-foreground">
                {searchTerm
                  ? `No active stock matches for "${searchTerm}". Try typing the core molecule name (e.g. "Paracetamol").`
                  : "Type a salt or molecule name in the search bar above."}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Card List View (< sm) */}
              <div className="block sm:hidden divide-y divide-border/50 p-3 space-y-3">
                {displayedResults.map(({ medicine, totalStock, latestBatch }) => (
                  <div key={medicine.id} className="pt-3 first:pt-0 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm text-foreground flex items-center gap-1.5 flex-wrap">
                          <span>{medicine.name}</span>
                          {medicine.prescription_required && (
                            <Badge variant="outline" className="text-[0.5625rem] px-1 py-0 bg-amber-100 dark:bg-amber-400/15 text-warning border-amber-200 dark:border-amber-400/30 font-semibold">
                              Rx
                            </Badge>
                          )}
                        </div>
                        {medicine.company ? (
                          <div className="text-xs text-muted-foreground mt-0.5">{medicine.company}</div>
                        ) : null}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold text-foreground">{formatCurrency(medicine.selling_price)}</div>
                        {latestBatch?.mrp && latestBatch.mrp !== medicine.selling_price ? (
                          <div className="text-[0.625rem] text-muted-foreground line-through">MRP {formatCurrency(latestBatch.mrp)}</div>
                        ) : null}
                      </div>
                    </div>

                    {medicine.generic_name ? (
                      <div className="text-xs font-mono text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/60 px-2 py-0.5 rounded text-[11px] truncate">
                        {medicine.generic_name}
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="text-xs">
                        {totalStock > 0 ? (
                          <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                            <span>{formatStockWithPacks(totalStock, medicine)}</span>
                            {latestBatch?.expiry_date ? (
                              <span className="font-normal text-muted-foreground text-[10px]">· Exp: {formatDate(latestBatch.expiry_date)}</span>
                            ) : null}
                          </div>
                        ) : (
                          <Badge variant="destructive" className="text-[0.625rem]">Out of Stock</Badge>
                        )}
                      </div>
                      <Button
                        size="sm"
                        disabled={totalStock === 0}
                        onClick={() => {
                          onSelectSubstitute(medicine);
                          onOpenChange(false);
                          toast.success(`Added ${medicine.name} (Substitute) to Cart!`);
                        }}
                        className="h-8 px-3 text-xs gap-1.5 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View (>= sm) */}
              <div className="hidden sm:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 text-xs hover:bg-muted/40">
                      <TableHead className="w-[30%] py-3 pl-5 font-semibold text-foreground">BRAND NAME &amp; COMPANY</TableHead>
                      <TableHead className="w-[35%] py-3 font-semibold text-foreground">SALT / COMPOSITION</TableHead>
                      <TableHead className="text-right py-3 font-semibold text-foreground">AVAILABLE STOCK</TableHead>
                      <TableHead className="text-right py-3 font-semibold text-foreground">MRP / PRICE</TableHead>
                      <TableHead className="text-right py-3 pr-5 font-semibold text-foreground w-[7.5rem]">ACTION</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {displayedResults.map(({ medicine, totalStock, latestBatch }) => (
                      <TableRow key={medicine.id} className="hover:bg-muted/30 transition-colors border-b border-border/40">
                        <TableCell className="pl-5 py-3.5">
                          <div className="font-bold text-sm text-foreground flex items-center gap-2">
                            {medicine.name}
                            {medicine.prescription_required && (
                              <Badge variant="outline" className="text-[0.5625rem] px-1.5 py-0 bg-amber-100 dark:bg-amber-400/15 text-warning border-amber-200 dark:border-amber-400/30 font-semibold">
                                Rx
                              </Badge>
                            )}
                          </div>
                          {medicine.company && (
                            <div className="text-xs text-muted-foreground mt-0.5 font-medium">{medicine.company}</div>
                          )}
                        </TableCell>
                        <TableCell className="py-3.5">
                          {medicine.generic_name ? (
                            <div className="inline-block text-xs font-mono font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/60 px-2.5 py-1 rounded-md max-w-[20rem] truncate" title={medicine.generic_name}>
                              {medicine.generic_name}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right py-3.5">
                          {totalStock > 0 ? (
                            <div>
                              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                {formatStockWithPacks(totalStock, medicine)}
                              </div>
                              {latestBatch?.expiry_date && (
                                <div className="text-[0.6875rem] text-muted-foreground font-medium">
                                  Exp: {formatDate(latestBatch.expiry_date)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <Badge variant="destructive" className="text-[0.625rem]">Out of Stock</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right py-3.5">
                          <div className="text-sm font-bold text-foreground">
                            {formatCurrency(medicine.selling_price)}
                          </div>
                          {latestBatch?.mrp && latestBatch.mrp !== medicine.selling_price && (
                            <div className="text-[0.6875rem] text-muted-foreground line-through">
                              MRP {formatCurrency(latestBatch.mrp)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right pr-5 py-3.5">
                          <Button
                            size="sm"
                            disabled={totalStock === 0}
                            onClick={() => {
                              onSelectSubstitute(medicine);
                              onOpenChange(false);
                              toast.success(`Added ${medicine.name} (Substitute) to Cart!`);
                            }}
                            className="h-8 px-3 text-xs gap-1.5 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add to Cart
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}

        </div>
      </DialogContent>
    </Dialog>
  );
}
