"use client";

import { useEffect, useState, useRef } from "react";
import { Search, Sparkles, Check, Plus, PackageCheck, AlertCircle, RefreshCw } from "lucide-react";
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
import { formatCurrency, formatDate } from "@/lib/utils";
import { toast } from "sonner";

export type SubstituteMedicine = {
  id: number;
  name: string;
  generic_name: string | null;
  company: string | null;
  unit_label: string;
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
    if (open) {
      const term = initialSalt || originalMedicineName || "";
      setSearchTerm(term);
      if (term) {
        searchSubstitutes(term, inStockOnly);
      } else {
        searchSubstitutes("", inStockOnly);
      }
    } else {
      setResults([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSalt, originalMedicineName]);

  async function searchSubstitutes(query: string, filterInStock: boolean) {
    setLoading(true);
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      let queryBuilder = supabase
        .from("medicines")
        .select("id, name, generic_name, company, unit_label, selling_price, gst_percent, prescription_required, barcode, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
        .eq("is_active", true)
        .eq("store_id", storeId);

      const trimmed = query.trim();
      if (trimmed) {
        // Search in generic_name first, or name if no match
        queryBuilder = queryBuilder.or(`generic_name.ilike.%${trimmed}%,name.ilike.%${trimmed}%`);
      } else {
        queryBuilder = queryBuilder.order("name", { ascending: true }).limit(25);
      }

      const { data, error } = await queryBuilder.limit(30);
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
      searchSubstitutes(val, inStockOnly);
    }, 250);
  }

  const todayStr = new Date().toISOString().slice(0, 10);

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
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-5 pb-3 border-b border-border bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">
                  Generic Salt &amp; Molecule Substitute Finder (पर्यायी औषध शोध)
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {originalMedicineName ? (
                    <>
                      Finding in-stock substitute brands for: <span className="font-semibold text-foreground">{originalMedicineName}</span>
                    </>
                  ) : (
                    "Find same-molecule alternate brands with active stock to offer patients."
                  )}
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="p-4 flex flex-col gap-3 border-b border-border bg-background">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Type Salt / Molecule (e.g., Paracetamol 650, Pantoprazole 40, Azithromycin)..."
                value={searchTerm}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="pl-9 h-9 text-xs"
                autoFocus
              />
            </div>
            <Button
              variant={inStockOnly ? "default" : "outline"}
              size="sm"
              onClick={() => setInStockOnly(!inStockOnly)}
              className="h-9 text-xs shrink-0"
            >
              <PackageCheck className="w-3.5 h-3.5 mr-1.5" />
              {inStockOnly ? "In-Stock Only" : "Show All"}
            </Button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-medium text-muted-foreground mr-1">Quick Salts:</span>
            {POPULAR_SALTS.map((salt) => (
              <button
                key={salt}
                type="button"
                onClick={() => {
                  setSearchTerm(salt);
                  searchSubstitutes(salt, inStockOnly);
                }}
                className="text-[11px] px-2 py-0.5 rounded-full border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 hover:text-primary transition-colors"
              >
                {salt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto min-h-[260px] p-0">
          {loading ? (
            <div className="flex items-center justify-center p-12 text-sm text-muted-foreground gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" /> Searching same-molecule brands...
            </div>
          ) : displayedResults.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center text-sm text-muted-foreground">
              <AlertCircle className="w-8 h-8 mb-2 text-muted-foreground/60" />
              <p className="font-medium text-foreground">No substitute brands found</p>
              <p className="text-xs mt-1 max-w-sm">
                {searchTerm
                  ? `No matching medicines with active stock found for "${searchTerm}". Try typing just the main molecule name (e.g., "Paracetamol").`
                  : "Type a salt or brand name in the search bar above."}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs">
                  <TableHead>Brand Name &amp; Company</TableHead>
                  <TableHead>Salt / Composition</TableHead>
                  <TableHead className="text-right">Available Stock</TableHead>
                  <TableHead className="text-right">MRP / Rate</TableHead>
                  <TableHead className="text-right w-[110px]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayedResults.map(({ medicine, totalStock, latestBatch }) => (
                  <TableRow key={medicine.id} className="hover:bg-accent/40">
                    <TableCell>
                      <div className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                        {medicine.name}
                        {medicine.prescription_required && (
                          <Badge variant="outline" className="text-[9px] px-1 py-0 bg-warning/15 text-warning border-warning/30">
                            Rx
                          </Badge>
                        )}
                      </div>
                      {medicine.company && (
                        <div className="text-[11px] text-muted-foreground mt-0.5">{medicine.company}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      {medicine.generic_name ? (
                        <div className="text-xs text-foreground font-medium font-mono">{medicine.generic_name}</div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {totalStock > 0 ? (
                        <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          {totalStock} {medicine.unit_label || "units"}
                          {latestBatch?.expiry_date && (
                            <div className="text-[10px] font-normal text-muted-foreground">
                              Exp: {formatDate(latestBatch.expiry_date)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-destructive">0 Stock</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="text-xs font-bold text-foreground">
                        {formatCurrency(medicine.selling_price)}
                      </div>
                      {latestBatch?.mrp && latestBatch.mrp !== medicine.selling_price && (
                        <div className="text-[10px] text-muted-foreground line-through">
                          MRP {formatCurrency(latestBatch.mrp)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        disabled={totalStock === 0}
                        onClick={() => {
                          onSelectSubstitute(medicine);
                          onOpenChange(false);
                          toast.success(`Added ${medicine.name} (Substitute) to Cart!`);
                        }}
                        className="h-7 px-2.5 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add to Cart
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
