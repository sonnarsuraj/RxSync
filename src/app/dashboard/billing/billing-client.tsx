"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Keyboard, Plus, Sparkles, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { CustomerFormDialog } from "@/app/dashboard/customers/customer-form-dialog";
import { SubstituteFinderDialog, type SubstituteMedicine } from "./substitute-finder-dialog";
import { BillingShortcutsDialog } from "./billing-shortcuts-dialog";
import { buildWhatsAppShareUrl } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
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
import { Textarea } from "@/components/ui/textarea";
import { checkout } from "@/lib/actions/billing";
import { createClient } from "@/lib/supabase/client";
import { formatCurrency, round2 } from "@/lib/utils";

const NEW_CUSTOMER_VALUE = "__new__";

type Customer = { id: number; name: string; phone: string | null };

type SearchResult = {
  id: number;
  name: string;
  generic_name?: string | null;
  company?: string | null;
  unit_label: string;
  selling_price: number;
  gst_percent: number;
  prescription_required: boolean;
  barcode: string | null;
  medicine_batches?: { id?: number; batch_no?: string; quantity_on_hand: number; expiry_date: string; mrp?: number | null }[] | null;
  // Outer-pack metadata (e.g. "10 strip" per box) — set on the medicine
  // catalog, display-only. When present, stock here is shown as both the
  // flat base-unit count (still the real number everything else uses) and
  // its box/strip breakdown, so staff don't have to do the division in
  // their head while checking shelf stock against a physical carton.
  secondary_pack_size?: number | null;
  secondary_unit_label?: string | null;
};

// e.g. "52 tablet in stock (5 box + 2 tablet)" — only when the medicine has
// an outer pack size configured and there's enough stock to form at least
// one full box; otherwise falls back to the plain flat count.
function formatStockWithPacks(availableStock: number, medicine: SearchResult): string {
  const packSize = medicine.secondary_pack_size;
  const packLabel = medicine.secondary_unit_label;
  const unitLabel = medicine.unit_label || "units";
  if (!packSize || packSize <= 1 || !packLabel || availableStock < packSize) {
    return `${availableStock} ${unitLabel} in stock`;
  }
  const boxes = Math.floor(availableStock / packSize);
  const remainder = availableStock % packSize;
  const breakdown = remainder > 0 ? `${boxes} ${packLabel} + ${remainder} ${unitLabel}` : `${boxes} ${packLabel}`;
  return `${availableStock} ${unitLabel} in stock (${breakdown})`;
}

type CartItem = {
  medicineId: number;
  medicineName: string;
  unitLabel: string;
  secondaryPackSize?: number | null;
  secondaryUnitLabel?: string | null;
  batchId: number;
  availableQty: number;
  expiryDate: string;
  quantity: number;
  freeQuantity: number;
  mrp: number;
  discountPercent: number;
  unitPrice: number;
  gstPercent: number;
  prescriptionRequired: boolean;
};

function getAvailableStock(medicine: SearchResult): number {
  const todayStr = new Date().toISOString().slice(0, 10);
  return (medicine.medicine_batches ?? [])
    .filter((b) => b.quantity_on_hand > 0 && b.expiry_date >= todayStr)
    .reduce((sum, b) => sum + b.quantity_on_hand, 0);
}

export function BillingClient({
  storeId,
  customers,
}: {
  storeId: number;
  customers: Customer[];
}) {
  const t = useTranslations("Billing");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const supabase = createClient();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [cart, setCart] = useState<CartItem[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem("rxsync_billing_cart");
        if (saved) return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse cart from sessionStorage", e);
      }
    }
    return [];
  });

  useEffect(() => {
    sessionStorage.setItem("rxsync_billing_cart", JSON.stringify(cart));
  }, [cart]);
  const [customerId, setCustomerId] = useState<string>("");
  const [customerList, setCustomerList] = useState(customers);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [substituteOpen, setSubstituteOpen] = useState(false);
  const [substituteInitialSalt, setSubstituteInitialSalt] = useState("");
  const [substituteOriginalName, setSubstituteOriginalName] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [paymentMode, setPaymentMode] = useState<"cash" | "card" | "upi" | "credit">(
    "cash",
  );
  const [amountPaid, setAmountPaid] = useState("0");
  const [amountPaidTouched, setAmountPaidTouched] = useState(false);
  const [prescriptionNote, setPrescriptionNote] = useState("");
  const [isPending, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const totalRef = useRef(0);

  function handleCustomerCreated(customer: { id: number; name: string; phone: string | null }) {
    setCustomerList((prev) => [...prev, customer].sort((a, b) => a.name.localeCompare(b.name)));
    setCustomerId(String(customer.id));
    setAddCustomerOpen(false);
  }

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery);
    setSearching(true);
    setHasSearched(false);
  }

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    
    if (!query.trim() && !isFocused) {
      queueMicrotask(() => {
        setResults([]);
        setSearching(false);
        setHasSearched(false);
      });
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      const searchTerm = query.trim();
      
      let queryBuilder = supabase
        .from("medicines")
        .select("id, name, generic_name, company, unit_label, selling_price, gst_percent, prescription_required, barcode, secondary_pack_size, secondary_unit_label, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
        .eq("is_active", true);

      if (storeId) {
        queryBuilder = queryBuilder.eq("store_id", storeId);
      }

      if (searchTerm) {
        queryBuilder = queryBuilder.or(`name.ilike.%${searchTerm}%,barcode.ilike.%${searchTerm}%,generic_name.ilike.%${searchTerm}%`).limit(10);
      } else {
        queryBuilder = queryBuilder.order("name", { ascending: true }).limit(20);
      }

      const { data, error } = await queryBuilder;

      if (error) {
        toast.error(t("searchFailed"));
        setResults([]);
      } else {
        setResults(data ?? []);
      }

      setHighlightedIndex(0);
      setSearching(false);
      setHasSearched(true);
    }, 250);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, isFocused]);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeEl = document.activeElement;
      const isTyping = activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;

      // F2 or '/' to focus medicine search input
      if ((e.key === "F2" || (e.key === "/" && !isTyping)) && activeEl !== document.getElementById("search-input")) {
        e.preventDefault();
        document.getElementById("search-input")?.focus();
      }

      // F4 for Salt Substitute Finder
      if (e.key === "F4") {
        e.preventDefault();
        setSubstituteInitialSalt("");
        setSubstituteOriginalName("");
        setSubstituteOpen(true);
      }

      // F8 or Ctrl+Enter / Cmd+Enter to complete checkout
      if (e.key === "F8" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        const checkoutBtn = document.getElementById("checkout-btn");
        if (checkoutBtn && !(checkoutBtn as HTMLButtonElement).disabled) {
          checkoutBtn.click();
        }
      }

      // Alt+N for Add New Customer
      if (e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        setAddCustomerOpen(true);
      }

      // Alt+C to focus customer select
      if (e.altKey && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        document.getElementById("customer-select-trigger")?.focus();
      }

      // Alt+M to cycle payment mode (cash -> card -> upi -> credit)
      if (e.altKey && (e.key === "m" || e.key === "M")) {
        e.preventDefault();
        const modes: ("cash" | "card" | "upi" | "credit")[] = ["cash", "card", "upi", "credit"];
        setPaymentMode((prev) => {
          const nextIndex = (modes.indexOf(prev) + 1) % modes.length;
          const nextMode = modes[nextIndex];
          if (!amountPaidTouched) {
            setAmountPaid((nextMode === "credit" ? 0 : totalRef.current).toFixed(2));
          }
          return nextMode;
        });
      }

      // ? for shortcuts help modal
      if (e.key === "?" && !isTyping) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }

      // Escape to clear/blur search
      if (e.key === "Escape" && activeEl === document.getElementById("search-input")) {
        (activeEl as HTMLElement).blur();
        setIsFocused(false);
        setQuery("");
        setResults([]);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [amountPaidTouched]);

  async function addMedicineToCart(medicine: SearchResult | SubstituteMedicine) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const { data: batch, error } = await supabase
      .from("medicine_batches")
      .select("id, expiry_date, quantity_on_hand, mrp")
      .eq("medicine_id", medicine.id)
      .gt("quantity_on_hand", 0)
      .gte("expiry_date", todayStr)
      .order("expiry_date", { ascending: true })
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      toast.error(t("searchFailed"));
      return;
    }

    if (!batch) {
      toast.error(t("outOfStock", { name: medicine.name }));
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.batchId === batch.id);
      if (existing) {
        return prev.map((item) =>
          item.batchId === batch.id
            ? { ...item, quantity: Math.min(item.quantity + 1, batch.quantity_on_hand - item.freeQuantity) }
            : item,
        );
      }
      return [
        ...prev,
        {
          medicineId: medicine.id,
          medicineName: medicine.name,
          unitLabel: medicine.unit_label,
          secondaryPackSize: medicine.secondary_pack_size,
          secondaryUnitLabel: medicine.secondary_unit_label,
          batchId: batch.id,
          availableQty: batch.quantity_on_hand,
          expiryDate: batch.expiry_date,
          quantity: 1,
          freeQuantity: 0,
          mrp: batch.mrp || medicine.selling_price,
          discountPercent: 0,
          unitPrice: medicine.selling_price,
          gstPercent: medicine.gst_percent,
          prescriptionRequired: medicine.prescription_required,
        },
      ];
    });
    setQuery("");
    setResults([]);
    setHasSearched(false);
  }

  function parseQuantityInput(
    rawInput: string,
    currentQty: number,
    packSize?: number | null,
  ): number {
    const trimmed = rawInput.trim().toLowerCase();
    if (!trimmed) return 0;

    // Supports typing e.g. "2b", "2box", "2boxes", "3s", "3strip", "3strips", "2p", "2pack"
    const boxMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:b|box|boxes|p|pack|packs|s|strip|strips)$/);
    if (boxMatch && packSize && packSize > 0) {
      const numPacks = parseFloat(boxMatch[1]);
      if (!isNaN(numPacks)) {
        return Math.round(numPacks * packSize);
      }
    }

    const parsed = parseInt(trimmed, 10);
    return isNaN(parsed) ? currentQty : parsed;
  }

  function updateItem(batchId: number, field: keyof CartItem, value: number) {
    setCart((prev) =>
      prev.map((item) => {
        if (item.batchId !== batchId) return item;
        
        let newValue = value;
        if (field === 'quantity') {
          newValue = Math.max(0, Math.min(value, item.availableQty - item.freeQuantity));
        } else if (field === 'freeQuantity') {
          newValue = Math.max(0, Math.min(value, item.availableQty - item.quantity));
        } else if (field === 'discountPercent') {
          newValue = Math.max(0, Math.min(value, 100));
        }

        return { ...item, [field]: newValue };
      }),
    );
  }

  function removeItem(batchId: number) {
    setCart((prev) => prev.filter((item) => item.batchId !== batchId));
  }

  let rawGst = 0;
  let inclusiveTotal = 0;

  for (const item of cart) {
    // create_sale declares v_line_total_inclusive/v_line_taxable_value/
    // v_line_gst as numeric(12,2) — Postgres rounds each to 2dp ON
    // ASSIGNMENT, per line, before they're ever summed. Rounding only the
    // final total (as this loop used to) skips that per-line step and can
    // land on a different last digit for a multi-item cart with mixed GST
    // rates. v_total/v_subtotal are also numeric(12,2), but summing
    // already-2dp values never produces a 3rd decimal, so no further
    // rounding is needed for inclusiveTotal itself — only the two
    // intermediate per-line values need it before the subtraction that
    // derives itemGst.
    const itemInclusiveTotal = round2(item.quantity * item.unitPrice * (1 - item.discountPercent / 100));
    const itemTaxableValue = round2(itemInclusiveTotal / (1 + item.gstPercent / 100));
    const itemGst = itemInclusiveTotal - itemTaxableValue;

    inclusiveTotal += itemInclusiveTotal;
    rawGst += itemGst;
  }

  let discount = 0;
  let discountInputError = false;
  const trimmedDiscountInput = discountAmount.trim();
  if (trimmedDiscountInput.endsWith("%")) {
    const percentText = trimmedDiscountInput.slice(0, -1).trim();
    const percent = Number(percentText);
    if (percentText === "" || isNaN(percent) || percent < 0) {
      discountInputError = trimmedDiscountInput !== "";
    } else {
      discount = inclusiveTotal * (percent / 100);
    }
  } else if (trimmedDiscountInput !== "") {
    const amount = Number(trimmedDiscountInput);
    if (isNaN(amount) || amount < 0) {
      discountInputError = true;
    } else {
      discount = amount;
    }
  }

  const maxDiscount = inclusiveTotal;
  const total = round2(Math.max(0, inclusiveTotal - discount));
  // totalRef exists so the Alt+M payment-mode shortcut (registered once in a
  // keydown effect below) can always read the current total without either
  // re-registering the listener on every render or going stale — but a ref
  // must never be written during render itself (React's rules disallow it;
  // it can also break under concurrent rendering, where a render can run
  // without ever committing). Mirrored into the ref via an effect instead.
  useEffect(() => {
    totalRef.current = total;
  }, [total]);

  // Mirrors create_sale's exact order — prorate CGST/SGST by the discount's
  // share of the pre-discount total, round each independently, then derive
  // the displayed Subtotal by subtraction — so this preview matches what
  // the server actually stores to the paisa, not just a direct rounding of
  // the raw taxable value (which can land on a different last digit).
  // Clamped to 1 — create_sale itself never computes a ratio above 1 (its
  // own guard rejects discount > total before the ratio is ever derived),
  // but the live preview re-renders on every keystroke, including while a
  // discount larger than the cart is still being typed and before Checkout
  // (which does enforce the same limit) is clickable.
  const discountRatio = discount > 0 && inclusiveTotal > 0 ? Math.min(discount / inclusiveTotal, 1) : 0;
  const halfGst = round2((rawGst / 2) * (1 - discountRatio));
  const cgst = halfGst;
  const sgst = halfGst;
  const gstTotal = cgst + sgst;
  const subtotal = round2(total - gstTotal);
  const requiresPrescription = cart.some((item) => item.prescriptionRequired);
  const effectiveAmountPaid = amountPaidTouched
    ? amountPaid
    : (paymentMode === "credit" ? 0 : total).toFixed(2);
  const paid = Number(effectiveAmountPaid) || 0;
  const balanceDue = Math.max(0, total - paid);
  const changeDue = Math.max(0, paid - total);

  function handleCheckout() {
    if (cart.length === 0) return;
    if (cart.some((item) => item.quantity <= 0)) {
      toast.error(t("zeroQuantityError"));
      return;
    }
    if (discountInputError) {
      toast.error(t("invalidDiscountInput"));
      return;
    }
    if (requiresPrescription && !prescriptionNote.trim()) {
      toast.error(t("prescriptionRequiredError"));
      return;
    }
    if (discount > maxDiscount) {
      toast.error(t("discountExceedsTotal"));
      return;
    }

    if (paid < total && !customerId) {
      toast.error(t("customerRequiredForCredit"));
      return;
    }

    startTransition(async () => {
      const result = await checkout({
        storeId,
        customerId: customerId ? Number(customerId) : null,
        items: cart.map((item) => ({
          medicineId: item.medicineId,
          batchId: item.batchId,
          quantity: item.quantity,
          freeQuantity: item.freeQuantity,
          mrp: item.mrp,
          discountPercent: item.discountPercent,
        })),
        discountAmount: discount,
        paymentMode,
        amountPaid: paid,
        prescriptionNote: prescriptionNote || undefined,
      });

      if (result.error) {
        const errorKeys: Record<string, string> = {
          insufficientStock: "insufficientStock",
          discountExceedsTotal: "discountExceedsTotal",
          customerRequiredForCredit: "customerRequiredForCredit",
          expiredBatch: "expiredBatchError",
          mrpExceeded: "mrpExceededError",
          prescriptionRequiredServer: "prescriptionRequiredError",
          creditLimitExceeded: "creditLimitExceededError",
          invalidQuantity: "zeroQuantityError",
          invalidDiscount: "invalidDiscountInput",
        };
        toast.error(t(errorKeys[result.error] ?? "saleFailed"));
        return;
      }

      // The server always re-derives price/GST from live catalog data rather
      // than trusting the cart's cached copy — if a medicine's price changed
      // between add-to-cart and checkout (carts persist across a session via
      // sessionStorage), the actually-charged total can differ from what was
      // shown here. Surface that rather than silently letting the printed
      // invoice be the first place it's noticed.
      if (typeof result.actualTotal === "number" && Math.abs(result.actualTotal - total) > 0.01) {
        toast.warning(t("priceChangedWarning", { amount: formatCurrency(result.actualTotal) }), {
          duration: 8000,
        });
      }

      const selCustomer = customerList.find((c) => String(c.id) === customerId);
      if (selCustomer?.phone) {
        const waMsg = `Hello ${selCustomer.name},\nThank you for your purchase at our pharmacy!\nInvoice Total: ₹${total.toFixed(2)}\nView Invoice: ${typeof window !== "undefined" ? window.location.origin : ""}/dashboard/sales/${result.saleId}/invoice\n\nThank you!`;
        toast.success(t("saleCompleted"), {
          action: {
            label: "WhatsApp Bill",
            onClick: () => window.open(buildWhatsAppShareUrl(selCustomer.phone!, waMsg), "_blank"),
          },
          duration: 8000,
        });
      } else {
        toast.success(t("saleCompleted"), {
          action: {
            label: "Print Invoice",
            onClick: () => window.open(`/dashboard/sales/${result.saleId}/invoice`, "_blank"),
          },
          duration: 5000,
        });
      }
      setCart([]);
      setCustomerId("");
      setDiscountAmount("0");
      setPrescriptionNote("");
      setAmountPaidTouched(false);
      setPaymentMode("cash");
      router.refresh();
    });
  }

  // Computed once per render, not via `Date.now()` inside the cart .map()
  // below — calling an impure function during render trips
  // react-hooks/purity; same idiom already established elsewhere in this
  // codebase for "N days from now" (reports/page.tsx).
  const in30Days = new Date();
  in30Days.setDate(in30Days.getDate() + 30);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.65fr_0.95fr]">
      <div className="rounded-lg border border-border bg-card text-card-foreground flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Input
              id="search-input"
              placeholder={t("searchPlaceholder")}
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setTimeout(() => setIsFocused(false), 200)}
              onKeyDown={(event) => {
                if (results.length === 0) return;
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setHighlightedIndex((i) => Math.min(i + 1, results.length - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setHighlightedIndex((i) => Math.max(i - 1, 0));
                } else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
                  event.preventDefault();
                  const medicine = results[highlightedIndex];
                  if (medicine) addMedicineToCart(medicine);
                }
              }}
              aria-describedby="billing-search-help"
              role="combobox"
              aria-expanded={(searching || hasSearched) && isFocused}
              aria-controls="billing-search-results"
              aria-activedescendant={results[highlightedIndex] ? `billing-search-option-${results[highlightedIndex].id}` : undefined}
              className="h-11"
            />
            {(searching || hasSearched) && isFocused ? (
              <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-[0_16px_40px_-24px_rgba(51,41,28,0.35)]">
                <div id="billing-search-results" role="listbox" className="flex max-h-72 flex-col overflow-y-auto p-1">
                  {searching ? (
                    <p className="px-3 py-2 text-sm text-muted-foreground">
                      {tCommon("loading")}
                    </p>
                  ) : results.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-muted-foreground">
                      {t("noSearchResults")}
                    </p>
                  ) : null}

                  {results.map((medicine, index) => {
                    const availableStock = getAvailableStock(medicine);
                    return (
                      <button
                        key={medicine.id}
                        id={`billing-search-option-${medicine.id}`}
                        role="option"
                        aria-selected={index === highlightedIndex}
                        type="button"
                        onClick={() => addMedicineToCart(medicine)}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        className={`flex items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors ${
                          index === highlightedIndex ? "bg-accent" : "hover:bg-accent"
                        } ${availableStock === 0 ? "opacity-75" : ""}`}
                      >
                        <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium truncate">{medicine.name}</span>
                            {medicine.prescription_required && (
                              <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.2 rounded bg-warning/15 text-warning border border-warning/30">
                                Rx
                              </span>
                            )}
                          </div>
                          {medicine.generic_name && (
                            <span className="text-[11px] text-muted-foreground line-clamp-1">
                              🧬 {medicine.generic_name}
                            </span>
                          )}
                          <div className="flex items-center gap-2 text-xs">
                            {availableStock > 0 ? (
                              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                {formatStockWithPacks(availableStock, medicine)}
                              </span>
                            ) : (
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-destructive">
                                  Out of stock
                                </span>
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSubstituteInitialSalt(medicine.generic_name || "");
                                    setSubstituteOriginalName(medicine.name);
                                    setSubstituteOpen(true);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.stopPropagation();
                                      setSubstituteInitialSalt(medicine.generic_name || "");
                                      setSubstituteOriginalName(medicine.name);
                                      setSubstituteOpen(true);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20 transition-colors"
                                >
                                  <Sparkles className="w-3 h-3" /> Find Substitutes (पर्यायी)
                                </span>
                              </div>
                            )}
                            {medicine.barcode && (
                              <span className="text-muted-foreground font-mono text-[11px]">
                                • {medicine.barcode}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col items-end shrink-0">
                          <span className="font-semibold text-foreground">
                            {formatCurrency(medicine.selling_price)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSubstituteInitialSalt("");
                setSubstituteOriginalName("");
                setSubstituteOpen(true);
              }}
              className="h-11 px-3 text-xs gap-1.5 bg-primary/5 border-primary/25 hover:bg-primary/10 text-primary font-medium"
              title="Find same-salt substitutes for any medicine (F4)"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Salt Substitutes</span>
              <kbd className="ml-1 rounded border border-primary/30 px-1 py-0.5 text-[10px] font-mono">F4</kbd>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShortcutsOpen(true)}
              className="h-11 px-2.5 text-xs gap-1.5"
              title="View POS keyboard shortcuts (?)"
            >
              <Keyboard className="w-4 h-4 text-muted-foreground" />
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">?</kbd>
            </Button>
          </div>
        </div>
        <p id="billing-search-help" className="text-xs text-muted-foreground">
          {t("searchHelp")}
        </p>

        {cart.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                <TableHead>{t("medicine")}</TableHead>
                <TableHead>{t("expiry")}</TableHead>
                <TableHead>MRP</TableHead>
                <TableHead>{t("quantity")}</TableHead>
                <TableHead>Free Qty</TableHead>
                <TableHead>Dis%</TableHead>
                <TableHead>{t("unitPrice")}</TableHead>
                <TableHead>{t("lineTotal")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {cart.map((item) => {
                const expiry = new Date(item.expiryDate);
                const isExpiringSoon = expiry <= in30Days;
                return (
                <TableRow key={item.batchId}>
                  <TableCell>
                    {item.medicineName}
                    {item.prescriptionRequired ? (
                      <span className="ml-1.5 rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold text-warning">
                        Rx
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className={isExpiringSoon ? "text-warning font-medium" : "text-muted-foreground"}>
                    {expiry.toLocaleDateString()}
                  </TableCell>
                  <TableCell>{formatCurrency(item.mrp)}</TableCell>
                  <TableCell className="align-top">
                    <div className="flex flex-col gap-1">
                      <Input
                        type="text"
                        defaultValue={item.quantity}
                        key={`${item.batchId}-${item.quantity}`}
                        aria-label={`${t("quantity")} — ${item.medicineName}`}
                        onBlur={(event) => {
                          const parsed = parseQuantityInput(event.target.value, item.quantity, item.secondaryPackSize);
                          updateItem(item.batchId, 'quantity', parsed);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            const parsed = parseQuantityInput((event.target as HTMLInputElement).value, item.quantity, item.secondaryPackSize);
                            updateItem(item.batchId, 'quantity', parsed);
                          }
                        }}
                        className="w-20 font-semibold"
                        placeholder="e.g. 2b or 10"
                      />
                      {item.secondaryPackSize && item.secondaryPackSize > 1 && item.secondaryUnitLabel ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {(() => {
                              const boxes = Math.floor(item.quantity / item.secondaryPackSize!);
                              const rem = item.quantity % item.secondaryPackSize!;
                              if (boxes > 0) {
                                return rem > 0
                                  ? `${boxes} ${item.secondaryUnitLabel} + ${rem} ${item.unitLabel}`
                                  : `${boxes} ${item.secondaryUnitLabel}`;
                              }
                              return `${item.quantity} ${item.unitLabel}`;
                            })()}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const newQty = item.quantity + item.secondaryPackSize!;
                              updateItem(item.batchId, 'quantity', newQty);
                            }}
                            className="text-[10px] text-primary hover:underline text-left font-medium cursor-pointer"
                            title={`Add +1 ${item.secondaryUnitLabel} (${item.secondaryPackSize} ${item.unitLabel})`}
                          >
                            +1 {item.secondaryUnitLabel}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0"
                      max={item.availableQty - item.quantity}
                      step="1"
                      inputMode="numeric"
                      value={item.freeQuantity}
                      aria-label={`Free quantity — ${item.medicineName}`}
                      onChange={(event) =>
                        updateItem(item.batchId, 'freeQuantity', Number(event.target.value))
                      }
                      className="w-16"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      inputMode="numeric"
                      value={item.discountPercent}
                      aria-label={`Discount percent — ${item.medicineName}`}
                      onChange={(event) =>
                        updateItem(item.batchId, 'discountPercent', Number(event.target.value))
                      }
                      className="w-16"
                    />
                  </TableCell>
                  <TableCell>{formatCurrency(item.unitPrice)}</TableCell>
                  <TableCell>{formatCurrency(item.quantity * item.unitPrice * (1 - item.discountPercent / 100))}</TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeItem(item.batchId)}
                    >
                      {t("remove")}
                    </Button>
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        ) : (
          <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {t("emptyCart")}
          </div>
        )}

        {requiresPrescription ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="prescriptionNote">{t("prescriptionNote")}</Label>
            <Textarea
              id="prescriptionNote"
              value={prescriptionNote}
              onChange={(event) => setPrescriptionNote(event.target.value)}
              placeholder={t("prescriptionNotePlaceholder")}
              className="min-h-28"
            />
          </div>
        ) : null}
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex flex-col gap-2">
            <Label>{t("customer")}</Label>
            <Select
              value={customerId}
              onValueChange={(value) => {
                if (value === NEW_CUSTOMER_VALUE) {
                  setAddCustomerOpen(true);
                  return;
                }
                setCustomerId(value ?? "");
              }}
            >
              <SelectTrigger id="customer-select-trigger" className="h-11">
                <SelectValue placeholder={t("walkInCustomer")}>
                  {(value: string | null) => {
                    const customer = customerList.find((entry) => String(entry.id) === value);
                    return customer
                      ? `${customer.name}${customer.phone ? ` (${customer.phone})` : ""}`
                      : t("walkInCustomer");
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_CUSTOMER_VALUE} className="font-medium text-primary">
                  <Plus className="h-3.5 w-3.5" />
                  {t("addNewCustomer")}
                </SelectItem>
                {customerList.length > 0 ? <SelectSeparator /> : null}
                {customerList.map((customer) => (
                  <SelectItem key={customer.id} value={String(customer.id)}>
                    {customer.name} {customer.phone ? `(${customer.phone})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="discountAmount">Discount (₹ or %)</Label>
            <Input
              id="discountAmount"
              type="text"
              placeholder="e.g. 10 or 15%"
              autoComplete="off"
              value={discountAmount}
              onChange={(event) => setDiscountAmount(event.target.value)}
              className="h-11"
            />
            {discountInputError ? (
              <p className="text-xs text-destructive">{t("invalidDiscountInput")}</p>
            ) : discount > maxDiscount ? (
              <p className="text-xs text-destructive">{t("discountExceedsTotal")}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label>{t("paymentMode")}</Label>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  ["cash", t("paymentCash")],
                  ["card", t("paymentCard")],
                  ["upi", t("paymentUpi")],
                  ["credit", t("paymentCredit")],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setPaymentMode(mode);
                    if (!amountPaidTouched) {
                      setAmountPaid((mode === "credit" ? 0 : total).toFixed(2));
                    }
                  }}
                  className={
                    paymentMode === mode
                      ? "rounded-lg border border-primary bg-primary py-2 text-xs font-semibold text-primary-foreground"
                      : "rounded-lg border border-border bg-card py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="amountPaid">{t("amountPaid")}</Label>
            <Input
              id="amountPaid"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={effectiveAmountPaid}
              onChange={(event) => {
                setAmountPaidTouched(true);
                setAmountPaid(event.target.value);
              }}
              className="h-11 text-lg font-medium"
            />
          </div>

          <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("subtotal")}</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("gst")}</span>
              <span>{formatCurrency(gstTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("discount")}</span>
              <span>-{formatCurrency(discount)}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between border-t border-foreground/80 py-2.5">
              <span className="text-sm font-semibold text-muted-foreground">{t("total")}</span>
              <span className="font-heading text-2xl font-bold">{formatCurrency(total)}</span>
            </div>
            {balanceDue > 0 ? (
              <div className="flex justify-between font-semibold text-warning">
                <span>{t("balanceDue")}</span>
                <span>{formatCurrency(balanceDue)}</span>
              </div>
            ) : null}
            {changeDue > 0 ? (
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("changeDue")}</span>
                <span>{formatCurrency(changeDue)}</span>
              </div>
            ) : null}
          </div>

          <Button
            id="checkout-btn"
            type="button"
            size="lg"
            disabled={cart.length === 0 || isPending}
            onClick={handleCheckout}
            className="h-12 text-base font-semibold"
          >
            {isPending ? t("processing") : t("completeSale")}
          </Button>

          <div className="flex items-center justify-center gap-2.5 pt-1 text-[11px] text-muted-foreground flex-wrap">
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                /
              </kbd>
              Search
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                F4
              </kbd>
              Substitutes
            </span>
            <span>•</span>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                ?
              </kbd>
              Shortcuts
            </button>
          </div>
        </CardContent>
      </Card>

      <CustomerFormDialog
        open={addCustomerOpen}
        onOpenChange={setAddCustomerOpen}
        onCreated={handleCustomerCreated}
      />

      <SubstituteFinderDialog
        open={substituteOpen}
        onOpenChange={setSubstituteOpen}
        storeId={storeId}
        initialSalt={substituteInitialSalt}
        originalMedicineName={substituteOriginalName}
        onSelectSubstitute={(medicine) => addMedicineToCart(medicine)}
      />

      <BillingShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
      />
    </div>
  );
}
