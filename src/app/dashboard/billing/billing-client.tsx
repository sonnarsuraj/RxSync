"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, BookmarkPlus, ChevronDown, Keyboard, PauseCircle, Plus, RotateCcw, ScanLine, Search, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { CustomerFormDialog } from "@/app/dashboard/customers/customer-form-dialog";
import { SearchableCustomerSelect } from "@/components/searchable-customer-select";
import { SubstituteFinderDialog, type SubstituteMedicine } from "./substitute-finder-dialog";
import { BillingShortcutsDialog } from "./billing-shortcuts-dialog";
import { HeldBillsMenu } from "./held-bills-menu";
import { BarcodeScannerDialog, type ScanOutcome } from "@/components/barcode-scanner-dialog";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { LinkBarcodeDialog } from "./link-barcode-dialog";
import { InvoiceShareDialog } from "@/components/invoice-share-dialog";
import { looksLikeBarcode, parseScan } from "@/lib/barcode-match";
import { scanFeedback } from "@/lib/scan-feedback";
import { useIsMobileDevice } from "@/hooks/use-is-mobile-device";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShortbookQuickAdd } from "@/components/shortbook-quick-add";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { checkout } from "@/lib/actions/billing";
import { CheckoutQrDialog, type CheckoutPaymentQr } from "./checkout-qr-dialog";
import { createClient } from "@/lib/supabase/client";
import { cn, formatCurrency, formatStockWithPacks, round2 } from "@/lib/utils";
import { todayKeyIST } from "@/lib/date-utils";
import { unusualQuantity } from "@/lib/unusual-quantity";
import { pickLatestCustomerRates, summarizeBelowCostCart, type CustomerSaleHistoryRow, type LastCustomerRate } from "@/lib/billing-cost";
import { CartItemRow } from "./components/cart-item-row";
import { BatchSwitcherSheet } from "./components/batch-switcher-sheet";
import { ScheduleH1DoctorStrip } from "./components/schedule-h1-doctor-strip";
import { PaymentModeDeck } from "./components/payment-mode-deck";
import { PosStickyDock } from "./components/pos-sticky-dock";
import { SaleSuccessSheet, type CompletedSale } from "./components/sale-success-sheet";
import { creditStatus } from "./components/billing-helpers";
import type { BatchOption, CartItem, Customer, PaymentMode } from "./components/billing-types";
import { buildCustomerAlertText } from "@/lib/customer-alerts";


// Billing.* translation key for each payment mode, so the mobile bar says "Udhaar" like the buttons do, not the raw "credit".
const PAYMENT_MODE_LABEL_KEY = {
  cash: "paymentCash",
  card: "paymentCard",
  upi: "paymentUpi",
  credit: "paymentCredit",
} as const;

// Puts the cursor back in the search box after an action. On a PHONE this is skipped: focusing pops the keyboard up
// and scrolls the page, which is the "shake" after every dialog or sale. Tablets and desktops keep it, because a
// barcode scanner gun types into the focused field.
function focusSearchInput() {
  if (typeof window !== "undefined" && window.matchMedia("(pointer: coarse) and (max-width: 767px)").matches) return;
  document.getElementById("search-input")?.focus({ preventScroll: true });
}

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
  rack_location?: string | null;
  medicine_batches?: { id?: number; batch_no?: string; quantity_on_hand: number; expiry_date: string; mrp?: number | null }[] | null;
  secondary_pack_size?: number | null;
  secondary_unit_label?: string | null;
};

// A parked bill: the full in-progress form, so resuming it is exactly where
// the counter left off. See held-bills-menu.tsx for why this is localStorage.
type HeldBill = {
  id: string;
  label: string;
  heldAt: string;
  total: number;
  cart: CartItem[];
  customerId: string;
  doctorName: string;
  doctorRegNo: string;
  discountAmount: string;
  paymentMode: PaymentMode;
  prescriptionNote: string;
};

// Scoped per store: a shared counter PC (or an admin switching stores while
// supporting them) must never surface one store's parked carts in another.
const heldBillsKey = (storeId: number) => `rxsync_held_bills:${storeId}`;
const cartKey = (storeId: number) => `rxsync_billing_cart:${storeId}`;
const MAX_HELD_BILLS = 10;

/** A rate never above the batch MRP (MRP 0 / unknown = no cap), as create_sale enforces. */
const capAtMrp = (price: number, mrp: number) => (mrp > 0 && price > mrp ? mrp : price);

function getAvailableStock(medicine: SearchResult): number {
  const todayStr = todayKeyIST();
  return (medicine.medicine_batches ?? [])
    .filter((b) => b.quantity_on_hand > 0 && b.expiry_date >= todayStr)
    .reduce((sum, b) => sum + b.quantity_on_hand, 0);
}

type RepeatSale = {
  saleNumber: string;
  customerId: number | null;
  items: { medicineId: number; quantity: number }[];
};

export function BillingClient({
  storeId,
  storeName = "",
  customers,
  initialCustomerId = null,
  canAddMedicine = false,
  canSetOpeningBalance = false,
  canViewCost = false,
  repeatSale = null,
  resumeHeldId = null,
  paymentQr = null,
}: {
  storeId: number;
  /** Printed at the top of the "sale completed" receipt summary. */
  storeName?: string;
  customers: Customer[];
  initialCustomerId?: string | null;
  /** Owner / pharmacist only: the "not found" row offers to add the medicine. */
  canAddMedicine?: boolean;
  /** Owner / pharmacist / accountant: "Add customer" here also takes their old udhaar (opening balance). */
  canSetOpeningBalance?: boolean;
  /** Owner / pharmacist / accountant / platform_admin: can view batch purchase cost (below-cost warning). */
  canViewCost?: boolean;
  repeatSale?: RepeatSale | null;
  /** ?resume=<id> from the dashboard's held-bills sheet: picks that parked bill up as soon as the counter is ready. */
  resumeHeldId?: string | null;
  paymentQr?: CheckoutPaymentQr | null;
}) {
  const t = useTranslations("Billing");
  const tCommon = useTranslations("Common");
  const tOrders = useTranslations("Orders");
  const tc = useTranslations("Corrections");
  const tp = useTranslations("BillingPos");
  const tcp = useTranslations("CustomersPlus");
  const router = useRouter();
  const supabase = createClient();
  const isMobile = useIsMobileDevice();

  const [query, setQuery] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  // Name typed in the search box when the owner chose "Add to shortbook" (dialog is mounted outside the dropdown).
  const [shortbookName, setShortbookName] = useState<string | null>(null);
  // A scanned barcode with no matching medicine: opens the "link it to a medicine" dialog.
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [addMedicineBarcode, setAddMedicineBarcode] = useState<string | null>(null);
  // The bill just completed for a customer with a phone: drives the "WhatsApp Bill" share dialog.
  const [shareSale, setShareSale] = useState<{
    saleId: number;
    billNo: string;
    customerName: string;
    customerPhone: string | null;
    total: number;
    saleDateLabel: string;
  } | null>(null);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  // How many of the first results are "most sold" picks (0 while typing a search).
  const [topCount, setTopCount] = useState(0);
  const topSellersRef = useRef<{ ids: number[]; at: number } | null>(null);
  // The empty-box list (best sellers, then A to Z), loaded when the page opens so the dropdown never waits on the network.
  const starterRef = useRef<{ data: SearchResult[]; topFirst: number; at: number } | null>(null);
  // The medicine typed in a search that found nothing, offered as a new medicine (opens the add form).
  const [addMedicineName, setAddMedicineName] = useState<string | null>(null);
  // The medicine row being added: the add waits for a network call, so a second tap on a slow connection must not add twice.
  const [addingId, setAddingId] = useState<number | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  // Starts empty on every render path (server AND the client's first
  // render) — reading sessionStorage inside the initializer made the
  // client's first render depend on `typeof window`, which is exactly the
  // hydration-mismatch pattern React warns about: SSR always sees `[]`, but
  // a client with a previously-saved cart would hydrate non-empty, so the
  // server-rendered "cart is empty" markup didn't match the client's first
  // paint (caught live 2026-09-21 — a real "Cart is empty" vs populated
  // <Table> hydration error on /dashboard/billing). Restored after mount
  // instead, once there's no server render left to mismatch against.
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);

  useEffect(() => {
    // Deferred past a microtask boundary, not called synchronously in the
    // effect body — same react-hooks/set-state-in-effect fix already
    // established elsewhere in this file (see CartNumberInput above).
    queueMicrotask(() => {
      try {
        const saved = sessionStorage.getItem(cartKey(storeId));
        if (saved) setCart(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to parse cart from sessionStorage", e);
      }
      setCartHydrated(true);
    });
  }, [storeId]);

  useEffect(() => {
    // Guards against overwriting the still-unread saved cart with this
    // component's initial `[]` on the very first effect pass, before the
    // restore effect above (which runs first, same pass) has actually
    // applied — its setCart() call only takes effect on the next render.
    if (!cartHydrated) return;
    sessionStorage.setItem(cartKey(storeId), JSON.stringify(cart));
  }, [cart, cartHydrated, storeId]);

  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [heldHydrated, setHeldHydrated] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem(heldBillsKey(storeId));
        if (saved) setHeldBills(JSON.parse(saved));
      } catch {
        // Unavailable/corrupt storage: start with no held bills.
      }
      setHeldHydrated(true);
    });
  }, [storeId]);

  useEffect(() => {
    if (!heldHydrated) return;
    try {
      localStorage.setItem(heldBillsKey(storeId), JSON.stringify(heldBills));
    } catch {
      // Storage full/blocked - held bills just won't survive a reload.
    }
  }, [heldBills, heldHydrated, storeId]);
  // FEFO auto-picks the earliest-expiring batch on add (see addMedicineToCart),
  // but a pharmacist sometimes needs to override that — e.g. dispensing from a
  // later batch because the earliest one's strip is already opened, or the
  // customer specifically wants the longer-dated one. Populated lazily, keyed
  // by medicineId, the first time that row's batch selector is opened.
  const [batchOptionsByMedicine, setBatchOptionsByMedicine] = useState<Record<number, BatchOption[]>>({});
  const [customerId, setCustomerId] = useState<string>(initialCustomerId ? String(initialCustomerId) : "");
  const [customerList, setCustomerList] = useState(customers);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [substituteOpen, setSubstituteOpen] = useState(false);
  const [substituteInitialSalt, setSubstituteInitialSalt] = useState("");
  const [substituteOriginalName, setSubstituteOriginalName] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [showDoctorFields, setShowDoctorFields] = useState(false);
  const [doctorRegNo, setDoctorRegNo] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [paymentMode, setPaymentMode] = useState<"cash" | "card" | "upi" | "credit">(
    "cash",
  );
  const [amountPaid, setAmountPaid] = useState("0");
  const [amountPaidTouched, setAmountPaidTouched] = useState(false);
  const [prescriptionNote, setPrescriptionNote] = useState("");
  const [isPending, startTransition] = useTransition();
  // Same bill content => same request id, so a retry after a dropped connection can never create a
  // second sale; any edit to the bill changes the fingerprint and therefore gets a fresh id.
  const checkoutAttemptRef = useRef<{ fingerprint: string; id: string } | null>(null);
  // Browser online/offline state, read through the external-store hook (no setState-in-effect); the server snapshot
  // says "online" so the banner never flashes during hydration.
  const online = useSyncExternalStore(
    (notify) => {
      window.addEventListener("online", notify);
      window.addEventListener("offline", notify);
      return () => {
        window.removeEventListener("online", notify);
        window.removeEventListener("offline", notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
  const [paymentReference, setPaymentReference] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  // Split payment: UPI mode with part of the bill taken in cash. `splitCash` is what was typed for the cash part.
  const [isSplit, setIsSplit] = useState(false);
  const [splitCash, setSplitCash] = useState("");
  // Cash bills settle to the whole rupee. On by default; the counter's choice is remembered on this device.
  const [roundOffOn, setRoundOffOn] = useState(true);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        if (localStorage.getItem(`rxsync_round_off:${storeId}`) === "0") setRoundOffOn(false);
      } catch {
        // remembering the choice is a convenience only
      }
    });
  }, [storeId]);
  function changeRoundOff(next: boolean) {
    setRoundOffOn(next);
    try {
      localStorage.setItem(`rxsync_round_off:${storeId}`, next ? "1" : "0");
    } catch {
      // see above
    }
  }
  // The bill just saved, shown as the success sheet until the cashier moves on to the next bill.
  const [completedSale, setCompletedSale] = useState<CompletedSale | null>(null);
  // The cart line whose batch is being changed (by batch id); its picker sheet is open while this is set.
  const [batchSheetFor, setBatchSheetFor] = useState<number | null>(null);
  // This store's three best sellers as one-tap chips (read from the same list the search box shows).
  const [topPicks, setTopPicks] = useState<SearchResult[]>([]);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const totalRef = useRef(0);
  // Search plumbing for scanners: a monotonically increasing id so a slow, superseded
  // response can't overwrite newer results; "Enter pressed mid-search" is remembered
  // and applied when the results land; and the keystroke-burst timer auto-submits
  // scanners that don't send an Enter.
  const searchSeqRef = useRef(0);
  const pendingEnterRef = useRef(false);
  const burstStartRef = useRef<number | null>(null);
  const autoScanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cartRef = useRef<CartItem[]>([]);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  // credit_balance comes back from createCustomer, so old udhaar entered in "Add customer" shows (and counts toward the
  // credit limit) at the counter immediately.
  function handleCustomerCreated(customer: { id: number; name: string; phone: string | null; credit_balance?: number }) {
    setCustomerList((prev) => [...prev, customer].sort((a, b) => a.name.localeCompare(b.name)));
    setCustomerId(String(customer.id));
    setAddCustomerOpen(false);
  }

  function handleQueryChange(nextQuery: string) {
    setQuery(nextQuery);
    // Typing (or a scanner "typing") means the field is in use: re-open the results
    // dropdown even if a previous add had closed it while the input kept focus.
    setIsFocused(true);
    setSearching(true);
    setHasSearched(false);
    pendingEnterRef.current = false;

    if (autoScanTimerRef.current) clearTimeout(autoScanTimerRef.current);
    if (!nextQuery) {
      burstStartRef.current = null;
      return;
    }
    burstStartRef.current ??= Date.now();

    // A whole barcode landing faster than anyone can type (or pasted) is a scan even
    // if the scanner is configured without an Enter suffix — submit it once the
    // burst goes quiet. Human typing is >100ms/char, scanners are a few ms/char.
    if (looksLikeBarcode(nextQuery)) {
      const msPerChar = (Date.now() - burstStartRef.current) / nextQuery.length;
      if (msPerChar < 40) {
        autoScanTimerRef.current = setTimeout(() => void submitBarcodeQuery(nextQuery), 150);
      }
    }
  }

  async function submitBarcodeQuery(code: string) {
    if (autoScanTimerRef.current) clearTimeout(autoScanTimerRef.current);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    searchSeqRef.current++;
    burstStartRef.current = null;
    pendingEnterRef.current = false;
    setQuery("");
    setResults([]);
    setSearching(false);
    setHasSearched(false);
    setIsFocused(false);
    await handleBarcodeScanned(code, "keyboard");
  }

  // The medicine ids this store sold most (by bill lines) in the last 30 days, cached for 10 minutes.
  async function getTopSellerIds(): Promise<number[]> {
    const cached = topSellersRef.current;
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.ids;
    if (!storeId) return [];
    const rpc = await supabase.rpc("top_selling_medicine_ids", { p_store_id: storeId, p_days: 30, p_limit: 12 });
    if (!rpc.error && Array.isArray(rpc.data)) {
      const ids = (rpc.data as (number | string)[]).map(Number);
      topSellersRef.current = { ids, at: Date.now() };
      return ids;
    }
    const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const { data, error } = await supabase
      .from("sale_items")
      .select("medicine_id, sales!inner(store_id, status, sale_date)")
      .eq("sales.store_id", storeId)
      .eq("sales.status", "completed")
      .gte("sales.sale_date", cutoff)
      .order("id", { ascending: false })
      .limit(3000)
      .returns<{ medicine_id: number }[]>();
    if (error || !data) return cached?.ids ?? [];
    const counts = new Map<number, number>();
    for (const row of data) counts.set(row.medicine_id, (counts.get(row.medicine_id) ?? 0) + 1);
    const ids = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id]) => id);
    topSellersRef.current = { ids, at: Date.now() };
    return ids;
  }

  const baseMedicineQuery = () => {
    let qb = supabase
      .from("medicines")
      .select("id, name, generic_name, company, unit_label, selling_price, gst_percent, prescription_required, barcode, rack_location, secondary_pack_size, secondary_unit_label, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
      .eq("is_active", true);
    if (storeId) qb = qb.eq("store_id", storeId);
    return qb;
  };

  // Empty box: this store's best sellers of the last 30 days first (most bills are a single tap), then A to Z.
  async function loadStarterList() {
    const topIds = await getTopSellerIds();
    const [topRes, restRes] = await Promise.all([
      topIds.length ? baseMedicineQuery().in("id", topIds) : Promise.resolve({ data: [], error: null }),
      baseMedicineQuery().order("name", { ascending: true }).limit(20),
    ]);
    const error = topRes.error ?? restRes.error;
    if (error) return { error, data: null as SearchResult[] | null, topFirst: 0 };
    const byId = new Map(((topRes.data ?? []) as unknown as SearchResult[]).map((m) => [m.id, m]));
    const top = topIds.map((id) => byId.get(id)).filter((m): m is SearchResult => !!m);
    const topSet = new Set(top.map((m) => m.id));
    const rest = ((restRes.data ?? []) as unknown as SearchResult[]).filter((m) => !topSet.has(m.id));
    const data = [...top, ...rest].slice(0, 20);
    const topFirst = Math.min(top.length, data.length);
    starterRef.current = { data, topFirst, at: Date.now() };
    setTopPicks(top.slice(0, 3));
    return { error: null, data, topFirst };
  }

  // Preload right after the billing page opens, so the first tap on the search box shows the list instantly.
  // Deferred to an idle moment so on a phone it never competes with the page's first paint; if the connection
  // is down it just fails quietly and the normal on-tap load (or the last good list) is used.
  useEffect(() => {
    if (!storeId) return;
    const run = () => void loadStarterList().catch(() => {});
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run, { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(run, 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  // Close the list when the user taps/clicks OUTSIDE the search box. This replaces a "close 200ms after blur" timer,
  // which raced with quick refocus taps and with taps on a result row.
  useEffect(() => {
    if (!isFocused) return;
    const onPointerDown = (event: PointerEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) setIsFocused(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isFocused]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    
    if (!query.trim() && !isFocused) {
      searchSeqRef.current++;
      queueMicrotask(() => {
        setResults([]);
        setSearching(false);
        setHasSearched(false);
      });
      return;
    }

    // Empty box with a preloaded list: show it right now, then always refresh it quietly (stock changes with every sale).
    const starter = !query.trim() ? starterRef.current : null;
    if (starter) {
      queueMicrotask(() => {
        setResults(starter.data);
        setTopCount(starter.topFirst);
        setHighlightedIndex(0);
        setSearching(false);
        setHasSearched(true);
      });
    }

    debounceRef.current = setTimeout(async () => {
      const seq = ++searchSeqRef.current;
      if (!starter) setSearching(true);
      // Commas/parens/wildcards would be parsed as PostgREST filter syntax inside .or(...)
      // — a scanned GS1 string like "(01)890…" would otherwise error the whole search.
      const searchTerm = query.trim().replace(/[,()%*\\]/g, " ").trim();
      
      const baseQuery = baseMedicineQuery;

      let data: SearchResult[] | null = null;
      let error: { message?: string } | null = null;
      let topFirst = 0;
      if (searchTerm) {
        const res = await baseQuery()
          .or(`name.ilike.%${searchTerm}%,barcode.ilike.%${searchTerm}%,generic_name.ilike.%${searchTerm}%`)
          .limit(10);
        data = res.data as unknown as SearchResult[] | null;
        error = res.error;
      } else {
        const starterRes = await loadStarterList();
        error = starterRes.error;
        data = starterRes.data;
        topFirst = starterRes.topFirst;
      }
      if (seq !== searchSeqRef.current) return;

      if (error) {
        toast.error(t("searchFailed"));
        setResults([]);
        setTopCount(0);
        pendingEnterRef.current = false;
      } else {
        setResults(data ?? []);
        setTopCount(topFirst);
        // Enter was pressed while this search was still running: add what it found.
        if (pendingEnterRef.current) {
          pendingEnterRef.current = false;
          if (data?.[0]) void addMedicineToCart(data[0]);
        }
      }

      setHighlightedIndex(0);
      setSearching(false);
      setHasSearched(true);
    // Typing waits 120ms (a fast typist still makes one request); opening the empty box searches at once.
    }, query.trim() ? 120 : 0);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, isFocused]);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const holdBillRef = useRef<() => void>(() => {});
  const nextBillRef = useRef<() => void>(() => {});

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeEl = document.activeElement;
      const isTyping = activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;
      // A dialog (add customer, shortbook...) is open: its fields own the keyboard, so billing shortcuts stay quiet.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;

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

      // F8, F9, or Ctrl+Enter / Cmd+Enter to complete checkout
      if (e.key === "F8" || e.key === "F9" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        const checkoutBtn = document.getElementById("checkout-btn");
        if (checkoutBtn && !(checkoutBtn as HTMLButtonElement).disabled) {
          checkoutBtn.click();
        }
      }

      // Alt+H to hold (park) the current bill
      if (e.altKey && (e.key === "h" || e.key === "H")) {
        e.preventDefault();
        holdBillRef.current();
      }

      // Ctrl+B: next bill. Closes the "sale completed" sheet; with a bill in progress it parks it (never loses it).
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        nextBillRef.current();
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
        setIsSplit(false);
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

  /**
   * Adds one unit of a medicine to the bill. Returns whether a unit was actually added
   * (scan feedback depends on it). Batch choice is FEFO — earliest-expiring batch that
   * still has units not already on the bill — unless `preferredBatchNo` (read from a
   * GS1 DataMatrix scan) names a batch that is in stock, in which case the pack the
   * cashier is actually holding wins.
   */
  async function addMedicineToCart(
    medicine: SearchResult | SubstituteMedicine,
    opts?: { preferredBatchNo?: string },
  ): Promise<boolean> {
    const todayStr = todayKeyIST();
    type CartBatchRow = { id: number; batch_no: string | null; expiry_date: string; quantity_on_hand: number; mrp: number | null; purchase_price?: number | null };
    const { data: batches, error } = canViewCost
      ? await supabase
          .from("v_medicine_batches")
          .select("id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price")
          .eq("medicine_id", medicine.id)
          .gt("quantity_on_hand", 0)
          .gte("expiry_date", todayStr)
          .order("expiry_date", { ascending: true })
          .limit(50)
          .returns<CartBatchRow[]>()
      : await supabase
          .from("medicine_batches")
          .select("id, batch_no, expiry_date, quantity_on_hand, mrp")
          .eq("medicine_id", medicine.id)
          .gt("quantity_on_hand", 0)
          .gte("expiry_date", todayStr)
          .order("expiry_date", { ascending: true })
          .limit(50)
          .returns<CartBatchRow[]>();

    if (error || !batches || batches.length === 0) {
      toast.error(t("outOfStock", { name: medicine.name }));
      return false;
    }

    const unitsInCart = (batchId: number) =>
      cartRef.current.find((item) => item.batchId === batchId)?.quantity ?? 0;
    const wanted = opts?.preferredBatchNo?.trim().toUpperCase();
    let batch = wanted
      ? batches.find((b) => (b.batch_no ?? "").toUpperCase() === wanted)
      : undefined;
    if (wanted && !batch) toast.info(t("scanBatchNotInStock", { batch: wanted }));
    batch ??= batches.find((b) => unitsInCart(b.id) < b.quantity_on_hand);

    if (!batch || unitsInCart(batch.id) >= batch.quantity_on_hand) {
      toast.error(t("outOfStock", { name: medicine.name }));
      return false;
    }
    const chosen = batch;

    setCart((prev) => {
      const existing = prev.find((item) => item.batchId === chosen.id);
      if (existing) {
        if (existing.quantity >= chosen.quantity_on_hand) {
          toast.error(t("outOfStock", { name: medicine.name }));
          return prev;
        }
        return prev.map((item) =>
          item.batchId === chosen.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }

      return [
        ...prev,
        {
          medicineId: medicine.id,
          medicineName: medicine.name,
          unitLabel: medicine.unit_label,
          rackLocation: (medicine as SearchResult).rack_location ?? null,
          secondaryPackSize: medicine.secondary_pack_size,
          secondaryUnitLabel: medicine.secondary_unit_label,
          batchId: chosen.id,
          batchNo: chosen.batch_no,
          availableQty: chosen.quantity_on_hand,
          expiryDate: chosen.expiry_date,
          quantity: 1,
          freeQuantity: 0,
          mrp: Number(chosen.mrp ?? medicine.selling_price),
          discountPercent: 0,
          // Never above the batch MRP: a medicine priced above it (a new smaller pack, a typo) used to fail the whole
          // bill. The line starts at the MRP instead and shows "was ₹…" so the mismatch stays visible.
          unitPrice: capAtMrp(Number(medicine.selling_price), Number(chosen.mrp ?? 0)),
          listPrice: Number(medicine.selling_price),
          gstPercent: Number(medicine.gst_percent),
          prescriptionRequired: medicine.prescription_required,
          ...(canViewCost ? { purchasePrice: chosen.purchase_price ?? null } : {}),
        },
      ];
    });

    setQuery("");
    setResults([]);
    setIsFocused(false);
    return true;
  }

  async function loadBatchOptionsForMedicine(medicineId: number) {
    const todayStr = todayKeyIST();
    const { data, error } = canViewCost
      ? await supabase
          .from("v_medicine_batches")
          .select("id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price")
          .eq("medicine_id", medicineId)
          .gt("quantity_on_hand", 0)
          .gte("expiry_date", todayStr)
          .order("expiry_date", { ascending: true })
          .returns<BatchOption[]>()
      : await supabase
          .from("medicine_batches")
          .select("id, batch_no, expiry_date, quantity_on_hand, mrp")
          .eq("medicine_id", medicineId)
          .gt("quantity_on_hand", 0)
          .gte("expiry_date", todayStr)
          .order("expiry_date", { ascending: true })
          .returns<BatchOption[]>();

    if (error || !data) return;
    setBatchOptionsByMedicine((prev) => ({ ...prev, [medicineId]: data }));
  }

  function switchCartItemBatch(item: CartItem, newBatchId: number) {
    if (newBatchId === item.batchId) return;
    const target = (batchOptionsByMedicine[item.medicineId] ?? []).find((b) => b.id === newBatchId);
    if (!target) return;

    setCart((prev) => {
      const withoutOld = prev.filter((row) => row.batchId !== item.batchId);
      const existingTargetRow = withoutOld.find((row) => row.batchId === newBatchId);

      // The target batch may already be its own cart line (e.g. added
      // separately earlier) — merge into it instead of creating a duplicate.
      if (existingTargetRow) {
        const mergedQty = Math.min(existingTargetRow.quantity + item.quantity, target.quantity_on_hand);
        return withoutOld.map((row) =>
          row.batchId === newBatchId ? { ...row, quantity: mergedQty } : row,
        );
      }

      const clampedQty = Math.min(item.quantity, target.quantity_on_hand);
      const clampedFree = Math.min(item.freeQuantity, Math.max(0, target.quantity_on_hand - clampedQty));

      return [
        ...withoutOld,
        {
          ...item,
          batchId: target.id,
          batchNo: target.batch_no,
          expiryDate: target.expiry_date,
          availableQty: target.quantity_on_hand,
          mrp: Number(target.mrp ?? item.mrp),
          // The new batch's MRP may be lower: never bill above it (create_sale would refuse the whole bill).
          unitPrice: Number(target.mrp ?? item.mrp) > 0 ? Math.min(item.unitPrice, Number(target.mrp ?? item.mrp)) : item.unitPrice,
          quantity: clampedQty,
          freeQuantity: clampedFree,
          // New batch = new cost and possibly a different bill's GST basis (reloaded by the backfill effect).
          ...(canViewCost ? { purchasePrice: target.purchase_price ?? null, costIncludesGst: undefined } : {}),
        },
      ];
    });
  }

  /**
   * Resolves a scanned code (camera or keyboard-wedge gun) to a medicine and bills one
   * unit. Understands plain EAN/UPC (incl. zero-padding variants) and GS1 DataMatrix
   * (matched by GTIN, billed from the exact batch printed on the pack when in stock).
   * An unrecognised code from the keyboard path opens the "link to a medicine" dialog;
   * the camera path reports it back to the scanner list instead of covering it.
   */
  async function handleBarcodeScanned(
    code: string,
    source: "camera" | "keyboard" = "camera",
  ): Promise<ScanOutcome> {
    const info = parseScan(code);
    if (!info.raw) return { ok: false, label: "" };

    let queryBuilder = supabase
      .from("medicines")
      .select("id, name, generic_name, company, unit_label, selling_price, gst_percent, prescription_required, barcode, rack_location, secondary_pack_size, secondary_unit_label, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
      .eq("is_active", true)
      .in("barcode", info.candidates);

    if (storeId) {
      queryBuilder = queryBuilder.eq("store_id", storeId);
    }

    const { data, error } = await queryBuilder.limit(5);

    if (error) {
      scanFeedback("error");
      toast.error(t("searchFailed"));
      return { ok: false, label: t("searchFailed") };
    }

    // Prefer the literal match over a zero-padded sibling if both somehow exist.
    const match = data?.find((m) => m.barcode === info.raw) ?? data?.[0];

    if (!match) {
      scanFeedback("error");
      if (source === "keyboard") {
        setUnknownBarcode(info.canonical);
      } else {
        toast.error(t("barcodeNotFound"));
      }
      return { ok: false, label: info.canonical, unknownCode: info.canonical };
    }

    const added = await addMedicineToCart(match, { preferredBatchNo: info.batchNo });
    scanFeedback(added ? "success" : "error");
    return { ok: added, label: match.name };
  }

  function updateItem(
    batchId: number,
    field: "quantity" | "freeQuantity" | "discountPercent" | "unitPrice",
    value: number,
  ) {
    setCart((prev) =>
      prev.map((item) => {
        if (item.batchId !== batchId) return item;
        const next = { ...item, [field]: value };
        if (field === "quantity") {
          next.quantity = Math.max(0, Math.min(value, item.availableQty));
        }
        if (field === "freeQuantity") {
          next.freeQuantity = Math.max(0, Math.min(value, item.availableQty - item.quantity));
        }
        if (field === "discountPercent") {
          next.discountPercent = Math.max(0, Math.min(value, 100));
        }
        if (field === "unitPrice") {
          // A rate must be a positive amount (free goods go in Free qty) and never above the batch MRP.
          if (!(value > 0)) return item;
          next.unitPrice = round2(item.mrp > 0 ? Math.min(value, item.mrp) : value);
        }
        return next;
      }),
    );
  }

  function removeItem(batchId: number) {
    setCart((prev) => prev.filter((item) => item.batchId !== batchId));
  }

  // Each line is rounded to paise exactly as the database does (a numeric(12,2) per line, line discount included), so
  // the total shown here is the total the bill really gets — which matters now that a cash bill settles to the rupee.
  const lineInclusive = (item: CartItem) => round2(item.quantity * item.unitPrice * (1 - item.discountPercent / 100));
  const subtotal = round2(cart.reduce((sum, item) => sum + lineInclusive(item), 0));

  const gstTotal = cart.reduce((sum, item) => {
    const lineTotal = item.quantity * item.unitPrice;
    const itemDiscount = lineTotal * (item.discountPercent / 100);
    const lineTaxable = lineTotal - itemDiscount;
    const gstFrac = item.gstPercent / 100;
    const itemGst = item.gstPercent > 0 ? (lineTaxable * gstFrac) / (1 + gstFrac) : 0;
    return sum + itemGst;
  }, 0);

  const rawDiscountStr = discountAmount.trim();
  const isPercentDiscount = rawDiscountStr.endsWith("%");
  const parsedDiscountVal = parseFloat(rawDiscountStr.replace("%", ""));
  const discountInputError =
    rawDiscountStr !== "" && rawDiscountStr !== "0" && isNaN(parsedDiscountVal);

  let discount = 0;
  if (!discountInputError && !isNaN(parsedDiscountVal) && parsedDiscountVal > 0) {
    if (isPercentDiscount) {
      discount = round2((subtotal * parsedDiscountVal) / 100);
    } else {
      discount = round2(parsedDiscountVal);
    }
  }

  const total = round2(Math.max(0, subtotal - discount));
  const maxDiscount = subtotal;

  // Cash round-off: the customer pays the bill to the nearest rupee (half up, same as the database). Never for UPI,
  // card, udhaar or a split — those settle the exact amount.
  const roundingActive = paymentMode === "cash" && roundOffOn && !isSplit && total > 0;
  const payable = roundingActive ? Math.round(total) : total;
  const roundOffAmount = round2(payable - total);

  // Mirrors the live cart total into a ref for the Alt+M keyboard shortcut
  // (registered once, needs the current total without re-registering the
  // listener every keystroke) — must run in an effect, not directly during
  // render (mutating a ref synchronously in the render body is a real React
  // anti-pattern flagged by react-hooks/refs, previously fixed this exact
  // way and since regressed back to a direct assignment).
  useEffect(() => {
    totalRef.current = total;
  }, [total]);

  const effectiveAmountPaid = isSplit
    ? payable
    : amountPaidTouched
      ? parseFloat(amountPaid) || 0
      : paymentMode === "credit"
        ? 0
        : payable;

  const balanceDue = paymentMode === "credit" ? payable : Math.max(0, payable - effectiveAmountPaid);
  const changeDue = paymentMode === "cash" ? Math.max(0, effectiveAmountPaid - payable) : 0;

  // A split bill is paid in full: the cash part, and the rest by UPI.
  const splitCashNum = isSplit ? round2(Math.max(0, parseFloat(splitCash) || 0)) : 0;
  const splitInvalid = isSplit && !(splitCashNum > 0 && splitCashNum < payable);

  const requiresPrescription = cart.some((item) => item.prescriptionRequired);

  function resetBillForm() {
    setCart([]);
    setShowDoctorFields(false);
    setCustomerId("");
    setDiscountAmount("0");
    setDoctorName("");
    setDoctorRegNo("");
    setPrescriptionNote("");
    setAmountPaidTouched(false);
    setPaymentMode("cash");
    setIsSplit(false);
    setSplitCash("");
    setPaymentReference("");
    setQrOpen(false);
    setQuery("");
    setResults([]);
  }

  function snapshotCurrentBill(): HeldBill {
    const customerName = customerList.find((c) => String(c.id) === customerId)?.name;
    const heldAt = new Date().toISOString();
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: customerName || t("walkInCustomer"),
      heldAt,
      total,
      cart,
      customerId,
      doctorName,
      doctorRegNo,
      discountAmount,
      paymentMode,
      prescriptionNote,
    };
  }

  function holdCurrentBill() {
    if (cart.length === 0) {
      toast.error(tc("holdEmptyCart"));
      return;
    }
    if (heldBills.length >= MAX_HELD_BILLS) {
      toast.error(tc("tooManyHeldBills", { max: MAX_HELD_BILLS }));
      return;
    }
    setHeldBills((prev) => [snapshotCurrentBill(), ...prev]);
    resetBillForm();
    toast.success(tc("billHeld"));
    setTimeout(focusSearchInput, 50);
  }

  function resumeHeldBill(id: string) {
    const bill = heldBills.find((b) => b.id === id);
    if (!bill) return;
    // Resuming while another bill is in progress swaps them instead of
    // throwing the current one away.
    const current = cart.length > 0 ? snapshotCurrentBill() : null;
    setHeldBills((prev) => {
      const rest = prev.filter((b) => b.id !== id);
      return current ? [current, ...rest] : rest;
    });
    setCart(bill.cart);
    setCustomerId(
      bill.customerId && customerList.some((c) => String(c.id) === bill.customerId) ? bill.customerId : "",
    );
    setDoctorName(bill.doctorName);
    setDoctorRegNo(bill.doctorRegNo);
    setDiscountAmount(bill.discountAmount);
    setPaymentMode(bill.paymentMode);
    setPrescriptionNote(bill.prescriptionNote);
    setAmountPaidTouched(false);
    setAmountPaid((bill.paymentMode === "credit" ? 0 : bill.total).toFixed(2));
    if (current) toast.info(tc("billSwapped"));
  }

  // Keeps the Alt+H keyboard handler (registered once) calling the current
  // render's holdCurrentBill, not a stale closure over an old cart.
  useEffect(() => {
    holdBillRef.current = holdCurrentBill;
    nextBillRef.current = startNextBill;
  });

  function startNextBill() {
    if (completedSale) {
      setCompletedSale(null);
    } else if (cart.length > 0) {
      holdCurrentBill();
      return;
    }
    setTimeout(focusSearchInput, 50);
  }

  // Repeat bill: runs once, after both the saved cart and held bills have
  // been restored (so an in-progress bill can be held instead of lost).
  const repeatStartedRef = useRef(false);
  const [repeatingLast, setRepeatingLast] = useState(false);

  /** Loads an old bill's medicines at today's prices and batches; a bill in progress is held first, never lost. */
  async function loadRepeatSale(repeatSale: RepeatSale) {
      const todayStr = todayKeyIST();
      const { data: meds, error: medsError } = await supabase
        .from("medicines")
        .select("id, name, unit_label, selling_price, gst_percent, prescription_required, rack_location, secondary_pack_size, secondary_unit_label, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
        .in("id", repeatSale.items.map((i) => i.medicineId))
        .eq("is_active", true);

      if (medsError) {
        toast.error(t("searchFailed"));
        return;
      }

      const newCart: CartItem[] = [];
      const missing: string[] = [];
      let shortCount = 0;
      for (const wanted of repeatSale.items) {
        const med = (meds ?? []).find((m) => m.id === wanted.medicineId);
        const batch = med?.medicine_batches
          ?.filter((b) => b.quantity_on_hand > 0 && b.expiry_date >= todayStr)
          .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))[0];
        if (!med || !batch) {
          missing.push(med?.name ?? `#${wanted.medicineId}`);
          continue;
        }
        const quantity = Math.min(wanted.quantity, batch.quantity_on_hand);
        if (quantity < wanted.quantity) shortCount++;
        newCart.push({
          medicineId: med.id,
          medicineName: med.name,
          unitLabel: med.unit_label,
          rackLocation: med.rack_location ?? null,
          secondaryPackSize: med.secondary_pack_size,
          secondaryUnitLabel: med.secondary_unit_label,
          batchId: batch.id,
          batchNo: batch.batch_no,
          availableQty: batch.quantity_on_hand,
          expiryDate: batch.expiry_date,
          quantity,
          freeQuantity: 0,
          mrp: Number(batch.mrp ?? med.selling_price),
          discountPercent: 0,
          unitPrice: capAtMrp(Number(med.selling_price), Number(batch.mrp ?? 0)),
          listPrice: Number(med.selling_price),
          gstPercent: Number(med.gst_percent),
          prescriptionRequired: med.prescription_required,
        });
      }

      if (newCart.length === 0) {
        toast.error(tc("repeatNothingInStock"));
      } else {
        if (cartRef.current.length > 0) {
          setHeldBills((prev) => [snapshotCurrentBill(), ...prev].slice(0, MAX_HELD_BILLS));
          toast.info(tc("billSwapped"));
        }
        resetBillForm();
        setCart(newCart);
        if (repeatSale.customerId && customerList.some((c) => c.id === repeatSale.customerId)) {
          setCustomerId(String(repeatSale.customerId));
        }
        toast.success(tc("repeatLoaded", { billNo: repeatSale.saleNumber }));
        if (shortCount > 0) toast.warning(tc("repeatShortStock", { count: shortCount }), { duration: 8000 });
      }
      if (missing.length > 0) {
        toast.warning(tc("repeatMissing", { names: missing.join(", ") }), { duration: 8000 });
      }
  }

  /** "Repeat last bill" under a picked customer. */
  async function repeatLastBill() {
    if (!customerId || repeatingLast) return;
    setRepeatingLast(true);
    try {
      const { data: sale, error } = await supabase
        .from("sales")
        .select("sale_number, customer_id, sale_items(medicine_id, quantity)")
        .eq("store_id", storeId)
        .eq("customer_id", Number(customerId))
        .eq("status", "completed")
        .order("sale_date", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) {
        toast.error(t("searchFailed"));
        return;
      }
      const qtyByMedicine = new Map<number, number>();
      for (const i of (sale?.sale_items ?? []) as { medicine_id: number; quantity: number }[]) {
        qtyByMedicine.set(i.medicine_id, (qtyByMedicine.get(i.medicine_id) ?? 0) + i.quantity);
      }
      if (!sale || qtyByMedicine.size === 0) {
        toast.info(tp("noLastBill"));
        return;
      }
      await loadRepeatSale({
        saleNumber: sale.sale_number,
        customerId: sale.customer_id,
        items: [...qtyByMedicine].map(([medicineId, quantity]) => ({ medicineId, quantity })),
      });
    } finally {
      setRepeatingLast(false);
    }
  }

  useEffect(() => {
    if (!repeatSale || !cartHydrated || !heldHydrated || repeatStartedRef.current) return;
    repeatStartedRef.current = true;
    void (async () => {
      await loadRepeatSale(repeatSale);
      // Drop ?repeat= so a reload doesn't load the bill again.
      router.replace("/dashboard/billing");
    })();
    // Runs once per page load by design (guarded by repeatStartedRef); the
    // other values are read at that moment, not tracked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repeatSale, cartHydrated, heldHydrated]);

  // Resume a held bill chosen on the dashboard. Same timing as repeat-bill: wait until the saved cart and the held
  // bills have been restored from this device, then act once and drop the ?resume= parameter.
  const resumeStartedRef = useRef(false);
  useEffect(() => {
    if (!resumeHeldId || !cartHydrated || !heldHydrated || resumeStartedRef.current) return;
    resumeStartedRef.current = true;
    // Deferred past a microtask boundary, like the other restore effects in this file (react-hooks/set-state-in-effect).
    const heldId = resumeHeldId;
    queueMicrotask(() => {
      if (heldBills.some((b) => b.id === heldId)) resumeHeldBill(heldId);
      else toast.warning(tc("heldBillMissing"));
      router.replace("/dashboard/billing");
    });
    // Runs once per page load by design (guarded by resumeStartedRef).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeHeldId, cartHydrated, heldHydrated]);

  function discardHeldBill(id: string) {
    setHeldBills((prev) => prev.filter((b) => b.id !== id));
  }

  function handleCheckout() {
    if (cart.length === 0) return;

    if (discountInputError || discount > maxDiscount) {
      toast.error(t("discountExceedsTotal"));
      return;
    }

    if (paymentMode === "credit" && !customerId) {
      toast.error(t("customerRequiredForCredit"));
      return;
    }

    if (isSplit && splitInvalid) {
      toast.error(tp("splitInvalid"));
      return;
    }

    if (requiresPrescription && !prescriptionNote.trim()) {
      toast.error(t("prescriptionRequiredError"));
      return;
    }

    // A cart restored from earlier in the day can hold a batch that has since expired; never offer it for sale.
    const todayCheck = todayKeyIST();
    const expiredLine = cart.find((item) => item.expiryDate < todayCheck);
    if (expiredLine) {
      toast.error(tp("expiredInCart", { name: expiredLine.medicineName }));
      return;
    }

    const oddLine = cart.find((item) => oddQuantity(item));
    if (oddLine) {
      toast.warning(tp("oddQtyBlocked", { name: oddLine.medicineName, qty: oddLine.quantity }));
      document.getElementById(`cart-line-${oddLine.batchId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    startTransition(async () => {
      // In cash mode the amount box is the cash TENDERED (the screen shows
      // "change due"); the change goes back to the customer, so only up to the
      // bill total was paid. Saving the tendered amount recorded e.g. "paid
      // ₹1,987.20" on a ₹1,589.76 bill (INV-20260929-0001). UPI/card can't
      // overpay either.
      const paid = isSplit ? payable : paymentMode === "credit" ? 0 : Math.min(effectiveAmountPaid, payable);
      const payload = {
        customerId: customerId ? Number(customerId) : null,
        items: cart.map((item) => ({
          medicineId: item.medicineId,
          batchId: item.batchId,
          quantity: item.quantity,
          freeQuantity: item.freeQuantity,
          mrp: item.mrp,
          discountPercent: item.discountPercent,
          // Only a rate changed at the counter is sent; otherwise create_sale prices the line from the medicine.
          unitPrice: item.listPrice !== undefined && Math.abs(item.unitPrice - item.listPrice) >= 0.005 ? item.unitPrice : undefined,
        })),
        discountAmount: discount,
        paymentMode,
        amountPaid: paid,
        cashPortion: isSplit ? splitCashNum : undefined,
        roundOff: roundingActive ? true : undefined,
        prescriptionNote: prescriptionNote || undefined,
        doctorName: doctorName.trim() || undefined,
        doctorRegNo: doctorRegNo.trim() || undefined,
        paymentReference: paymentMode === "upi" || paymentMode === "card" ? paymentReference.trim() || undefined : undefined,
      };
      const fingerprint = JSON.stringify(payload);
      if (checkoutAttemptRef.current?.fingerprint !== fingerprint) {
        checkoutAttemptRef.current = { fingerprint, id: crypto.randomUUID() };
      }
      const requestId = checkoutAttemptRef.current.id;

      // A thrown error means the request itself failed (connection dropped), not that the sale was
      // refused. Retry a couple of times with the same request id (safe: the server returns the
      // already-saved sale instead of duplicating it); the cart stays untouched either way.
      let result: Awaited<ReturnType<typeof checkout>> | null = null;
      for (let attempt = 0; attempt < 3 && !result; attempt++) {
        try {
          result = await checkout({ ...payload, requestId });
        } catch {
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
        }
      }
      if (!result) {
        toast.error(t("connectionLostBillSafe"), { duration: 10000 });
        return;
      }
      checkoutAttemptRef.current = null;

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
          invalidRate: "invalidRateError",
        };
        toast.error(result.error === "invalidSplit" ? tp("splitInvalid") : t(errorKeys[result.error] ?? "saleFailed"));
        return;
      }

      if (typeof result.actualTotal === "number" && Math.abs(result.actualTotal - payable) > 0.01) {
        toast.warning(t("priceChangedWarning", { amount: formatCurrency(result.actualTotal) }), {
          duration: 8000,
        });
      }

      const selCustomer = customerList.find((c) => String(c.id) === customerId);
      const saleId = result.saleId as number;
      const billTotal = typeof result.actualTotal === "number" ? result.actualTotal : payable;
      setCompletedSale({
        saleId,
        billNo: result.saleNumber ?? String(saleId),
        timeLabel: new Date()
          .toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true })
          .toUpperCase(),
        customerName: selCustomer?.name ?? null,
        customerPhone: selCustomer?.phone ?? null,
        total: Number(billTotal),
        paid: Math.min(paid, Number(billTotal)),
        paymentLabel: isSplit ? `${t(PAYMENT_MODE_LABEL_KEY.cash)} + ${t(PAYMENT_MODE_LABEL_KEY.upi)}` : t(PAYMENT_MODE_LABEL_KEY[paymentMode]),
        lines: cart.map((item) => ({ name: item.medicineName, quantity: item.quantity })),
      });
      toast.success(t("saleCompleted"), { duration: 3000 });

      // Reset form state for fast repeated counter billing!
      resetBillForm();
      router.refresh();

      // The cursor goes back to the search box when the cashier taps "Next bill" (the success sheet is covering it).
    });
  }

  const todayYmd = todayKeyIST();
  const selectedCustomer = customerList.find((c) => String(c.id) === customerId) ?? null;
  const creditBlocked = paymentMode === "credit" && !customerId;
  // Backfill batch purchase cost (restored / held / repeated carts) and whether that cost includes GST (the batch's
  // latest purchase bill), so the below-cost check compares like with like. Only for roles allowed to see cost.
  useEffect(() => {
    if (!canViewCost || cart.length === 0) return;
    const missingBatchIds = [
      ...new Set(cart.filter((i) => i.purchasePrice === undefined || i.costIncludesGst === undefined).map((i) => i.batchId)),
    ];
    if (missingBatchIds.length === 0) return;
    let alive = true;
    void Promise.all([
      supabase
        .from("v_medicine_batches")
        .select("id, purchase_price")
        .in("id", missingBatchIds)
        .returns<{ id: number; purchase_price: number | null }[]>(),
      supabase
        .from("purchase_items")
        .select("batch_id, purchases!inner(is_gst_inclusive)")
        .in("batch_id", missingBatchIds)
        .order("id", { ascending: false })
        .returns<{ batch_id: number; purchases: { is_gst_inclusive: boolean | null } | null }[]>(),
    ]).then(([costRes, basisRes]) => {
      if (!alive || !costRes.data) return;
      const costMap = new Map(costRes.data.map((b) => [b.id, b.purchase_price]));
      const inclMap = new Map<number, boolean>();
      for (const row of basisRes.data ?? []) {
        if (!inclMap.has(row.batch_id)) inclMap.set(row.batch_id, row.purchases?.is_gst_inclusive !== false);
      }
      setCart((prev) =>
        prev.map((item) =>
          missingBatchIds.includes(item.batchId) && (item.purchasePrice === undefined || item.costIncludesGst === undefined)
            ? {
                ...item,
                purchasePrice: item.purchasePrice === undefined ? (costMap.get(item.batchId) ?? null) : item.purchasePrice,
                costIncludesGst: inclMap.get(item.batchId) ?? true,
              }
            : item,
        ),
      );
    });
    return () => {
      alive = false;
    };
  }, [canViewCost, cart, supabase]);

  // "Last time: ₹X on DD Mon" for the selected customer + medicines in cart (one batched query per customer/new med).
  const cartMedKey = [...new Set(cart.map((i) => i.medicineId))].sort((a, b) => a - b).join(",");
  // How much of each medicine this store usually sells at once, to question a likely slip (100 for 10).
  const [pastQuantities, setPastQuantities] = useState<Record<number, number[]>>({});
  const pastQtyAskedRef = useRef<Set<number>>(new Set());
  const [confirmedQty, setConfirmedQty] = useState<Set<string>>(() => new Set());
  const oddQuantity = (item: CartItem) =>
    confirmedQty.has(`${item.batchId}:${item.quantity}`) ? null : unusualQuantity(item.quantity, pastQuantities[item.medicineId] ?? []);

  useEffect(() => {
    for (const id of cartMedKey ? cartMedKey.split(",").map(Number) : []) {
      if (pastQtyAskedRef.current.has(id)) continue;
      pastQtyAskedRef.current.add(id);
      void supabase
        .from("sale_items")
        .select("quantity, sales!inner(store_id, status)")
        .eq("medicine_id", id)
        .eq("sales.store_id", storeId)
        .eq("sales.status", "completed")
        .order("id", { ascending: false })
        .limit(60)
        .then(({ data, error }) => {
          if (error) pastQtyAskedRef.current.delete(id); // tried again when the cart changes
          else setPastQuantities((prev) => ({ ...prev, [id]: (data ?? []).map((r) => Number(r.quantity)) }));
        });
    }
  }, [cartMedKey, storeId, supabase]);

  const lastRateCacheRef = useRef<Map<string, LastCustomerRate | null>>(new Map());
  const lastRateSeqRef = useRef(0);
  const [lastRates, setLastRates] = useState<Map<number, LastCustomerRate>>(() => new Map());

  useEffect(() => {
    const seq = ++lastRateSeqRef.current;
    if (!customerId || !cartMedKey) {
      queueMicrotask(() => {
        if (seq === lastRateSeqRef.current) setLastRates(new Map());
      });
      return;
    }
    const medIds = cartMedKey.split(",").map(Number);
    const cache = lastRateCacheRef.current;
    const uncached = medIds.filter((id) => !cache.has(`${customerId}:${id}`));
    const buildFromCache = () => {
      const next = new Map<number, LastCustomerRate>();
      for (const id of medIds) {
        const hit = cache.get(`${customerId}:${id}`);
        if (hit) next.set(id, hit);
      }
      return next;
    };

    if (uncached.length === 0) {
      queueMicrotask(() => {
        if (seq === lastRateSeqRef.current) setLastRates(buildFromCache());
      });
      return;
    }

    void supabase
      .from("sale_items")
      .select("medicine_id, unit_price, sale_id, sales!inner(sale_date, status, customer_id, store_id)")
      .eq("sales.store_id", storeId)
      .eq("sales.customer_id", Number(customerId))
      .eq("sales.status", "completed")
      .in("medicine_id", uncached)
      .order("sale_id", { ascending: false })
      .limit(200)
      .then(({ data }) => {
        if (seq !== lastRateSeqRef.current) return;
        if (data) {
          type RawRow = {
            medicine_id: number;
            unit_price: number;
            sale_id: number;
            sales: { sale_date: string; status: string } | null;
          };
          const mapped: CustomerSaleHistoryRow[] = (data as unknown as RawRow[])
            .filter((r) => r.sales)
            .map((r) => ({
              medicineId: Number(r.medicine_id),
              unitPrice: Number(r.unit_price),
              saleId: Number(r.sale_id),
              saleDate: r.sales!.sale_date,
              status: r.sales!.status,
            }));
          const picked = pickLatestCustomerRates(mapped);
          for (const id of uncached) {
            cache.set(`${customerId}:${id}`, picked.get(id) ?? null);
          }
        }
        setLastRates(buildFromCache());
      });
  }, [customerId, cartMedKey, storeId, supabase]);

  const belowCostSummary = canViewCost
    ? summarizeBelowCostCart(
        cart.map((item) => ({
          unitPrice: item.unitPrice,
          discountPercent: item.discountPercent,
          gstPercent: item.gstPercent,
          quantity: item.quantity,
          purchasePrice: item.purchasePrice,
          costIncludesGst: item.costIncludesGst,
        })),
      )
    : { count: 0, totalLoss: 0 };

  const checkoutDisabled = cart.length === 0 || isPending || creditBlocked;
  const batchSheetItem = batchSheetFor === null ? null : (cart.find((i) => i.batchId === batchSheetFor) ?? null);
  const discountMessage = discountInputError ? t("invalidDiscountInput") : discount > maxDiscount ? t("discountExceedsTotal") : null;
  const khataBalance = Number(selectedCustomer?.credit_balance ?? 0);
  const udhaarAfter = selectedCustomer ? creditStatus(khataBalance, selectedCustomer.credit_limit ?? null, payable) : null;

  function pickDoctor(name: string, regNo: string) {
    setDoctorName(name);
    setDoctorRegNo(regNo);
    // The server wants a prescription note on any bill with a prescription-only medicine; a recorded prescriber is it.
    if (!prescriptionNote.trim()) setPrescriptionNote(`Prescribed by Dr. ${name.replace(/^dr\.?\s*/i, "")}${regNo ? ` (Reg: ${regNo})` : ""}`);
  }

  function clearCart() {
    if (cart.length === 0) return;
    const previous = cart;
    setCart([]);
    toast(tp("cartCleared"), { action: { label: tp("undo"), onClick: () => setCart(previous) }, duration: 6000 });
  }

  return (
    // pb-44 on phones: room for the checkout dock plus the bottom nav.
    <div className="grid grid-cols-1 gap-3.5 pb-44 sm:pb-0 lg:grid-cols-[minmax(0,1.45fr)_minmax(20rem,1fr)] xl:grid-cols-[1.65fr_0.95fr]">
      {!online ? (
        <div role="status" className="col-span-full rounded-lg border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 px-4 py-2.5 text-sm font-medium text-warning">
          {t("connectionLostBanner")}
        </div>
      ) : null}

      <div className="flex min-w-0 flex-col gap-3.5">
        {/* Zone 1: search + quick chips */}
        <section className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-4">
          <div
            ref={searchBoxRef}
            className="relative"
            onBlur={(event) => {
              // Keyboard users tabbing to another control: close. (Taps outside are handled by the pointerdown listener.)
              const next = event.relatedTarget as Node | null;
              if (next && !searchBoxRef.current?.contains(next)) setIsFocused(false);
            }}
          >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
            <Input
              id="search-input"
              className={cn("h-12 rounded-xl pl-10 text-base sm:text-sm", isMobile ? "pr-24" : "pr-12")}
              placeholder={t("searchPlaceholder")}
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              onFocus={() => setIsFocused(true)}
              // A click re-opens the list even when the box already has focus (after adding a medicine it keeps focus
              // but the list is closed, and a focus event never fires again).
              onClick={() => setIsFocused(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
                  event.preventDefault();
                  // A scanner sends the whole code + Enter within a few ms — long before
                  // the 250ms search debounce could have produced results — so a
                  // barcode-shaped entry is resolved directly, never via the result list.
                  if (looksLikeBarcode(query)) {
                    void submitBarcodeQuery(query);
                  } else if (searching) {
                    // Results for what was typed haven't arrived: add the top hit when
                    // they do, instead of acting on a stale list.
                    pendingEnterRef.current = true;
                  } else {
                    const targetMedicine = results[highlightedIndex];
                    if (targetMedicine) void addMedicineToCart(targetMedicine);
                  }
                  return;
                }
                if (results.length === 0) return;
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setHighlightedIndex((i) => Math.min(i + 1, results.length - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setHighlightedIndex((i) => Math.max(i - 1, 0));
                }
              }}
            />

            <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
              {isMobile ? (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={t("scanBarcode")}
                  title={t("scanBarcode")}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setScannerOpen(true)}
                  className="flex size-10 items-center justify-center rounded-lg text-primary transition-colors hover:bg-primary/10 active:scale-95"
                >
                  <ScanLine className="size-5" strokeWidth={1.75} />
                </button>
              ) : null}
              {/* Browse: opens/closes the list with one clear tap, without raising the phone keyboard. */}
              <button
                type="button"
                tabIndex={-1}
                aria-label={t("browseMedicines")}
                aria-expanded={isFocused}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setIsFocused((open) => !open)}
                className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
              >
                <ChevronDown className={cn("size-4 transition-transform", isFocused && "rotate-180")} />
              </button>
            </div>

            {isFocused && (searching || hasSearched) ? (
              <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[min(18rem,45dvh)] touch-pan-y overflow-y-auto overscroll-contain rounded-md border border-border bg-popover p-1 shadow-md">
                {searching ? (
                  <p className="p-3 text-center text-sm text-muted-foreground">
                    {tCommon("loading")}
                  </p>
                ) : results.length === 0 ? (
                  <div className="flex flex-col gap-1 p-2">
                    <p className="p-2 text-center text-sm text-muted-foreground">
                      {query.trim() ? `${t("noSearchResults")} ${t("noResultHint")}` : t("noSearchResults")}
                    </p>
                    {query.trim() ? (
                      <>
                        {canAddMedicine ? (
                          <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              const typed = query.trim();
                              // Digits that look like a barcode are a barcode, not a medicine name: the add form's
                              // barcode field looks the product up for us.
                              if (looksLikeBarcode(typed)) setAddMedicineBarcode(typed);
                              else setAddMedicineName(typed);
                              setIsFocused(false);
                            }}
                            className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-left text-sm font-medium text-primary transition-colors hover:bg-accent"
                          >
                            <Plus className="size-4 shrink-0" />
                            <span className="min-w-0 break-words">
                              {looksLikeBarcode(query.trim())
                                ? t("noResultAddBarcode", { code: query.trim() })
                                : t("noResultAdd", { name: query.trim() })}
                            </span>
                          </button>
                        ) : null}
                        {looksLikeBarcode(query.trim()) ? null : (
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setSubstituteInitialSalt(query.trim());
                            setSubstituteOriginalName(query.trim());
                            setSubstituteOpen(true);
                            setIsFocused(false);
                          }}
                          className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-left text-sm font-medium text-emerald-700 transition-colors hover:bg-accent dark:text-emerald-400"
                        >
                          <Sparkles className="size-4 shrink-0" />
                          <span>{t("noResultSubstitutes")}</span>
                        </button>
                        )}
                        {looksLikeBarcode(query.trim()) ? null : (
                          <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              setShortbookName(query.trim());
                              setIsFocused(false);
                            }}
                            className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-left text-sm font-medium text-amber-700 transition-colors hover:bg-accent dark:text-amber-400"
                          >
                            <BookmarkPlus className="size-4 shrink-0" />
                            <span>{tOrders("shortbook.addButton")}</span>
                          </button>
                        )}
                      </>
                    ) : null}
                  </div>
                ) : (
                  results.map((medicine, index) => {
                    const stockAvailable = getAvailableStock(medicine);
                    const isHighlighted = index === highlightedIndex;
                    const sectionLabel =
                      topCount > 0 && index === 0
                        ? t("bestSellers")
                        : topCount > 0 && index === topCount
                          ? t("allMedicinesAZ")
                          : null;

                    return (
                      <Fragment key={medicine.id}>
                        {sectionLabel ? (
                          <p className="px-2 pb-0.5 pt-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">
                            {sectionLabel}
                          </p>
                        ) : null}
                      <button
                        type="button"
                        // Keep the search box focused (no blur) while a row is pressed...
                        onMouseDown={(e) => e.preventDefault()}
                        // ...and add on CLICK, not pointer-down: a finger that lands on a row to scroll the list
                        // is not a tap, and pointer-down added the medicine (and closed the list) mid-scroll.
                        onClick={async () => {
                          if (addingId !== null) return;
                          setAddingId(medicine.id);
                          try {
                            await addMedicineToCart(medicine);
                          } finally {
                            setAddingId(null);
                          }
                        }}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        aria-busy={addingId === medicine.id}
                        className={cn(
                          "flex min-h-12 w-full items-center justify-between gap-3 rounded-md p-2.5 text-left text-sm transition-colors cursor-pointer",
                          isHighlighted ? "bg-accent text-accent-foreground" : "hover:bg-accent hover:text-accent-foreground",
                          addingId === medicine.id ? "opacity-60" : "",
                        )}
                      >
                        <div>
                          <p className="font-medium">{medicine.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {medicine.company ?? medicine.generic_name ?? "—"}
                            {medicine.rack_location ? (
                              <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-px text-[0.625rem] font-medium text-primary">
                                {tp("rackLabel", { rack: medicine.rack_location })}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">
                            {formatCurrency(medicine.selling_price)}
                          </p>
                          <p
                            className={cn(
                              "text-xs",
                              stockAvailable > 0
                                ? "text-muted-foreground"
                                : "font-medium text-destructive",
                            )}
                          >
                            {formatStockWithPacks(stockAvailable, medicine)}
                          </p>
                        </div>
                      </button>
                      </Fragment>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>

          {shortbookName !== null ? (
            <ShortbookQuickAdd key={shortbookName} hideTrigger open onOpenChange={(next) => { if (!next) setShortbookName(null); }} defaultItemName={shortbookName} />
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSubstituteInitialSalt("");
                setSubstituteOriginalName("");
                setSubstituteOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-3 text-xs font-medium text-primary transition-colors hover:bg-primary/10 active:scale-95"
            >
              <Sparkles className="size-3.5" strokeWidth={1.75} />
              {tp("chipSubstitutes")}
              <kbd className="hidden rounded border border-primary/30 px-1 font-mono text-[0.5625rem] sm:inline">F4</kbd>
            </button>
            {topPicks.map((m) => (
              <button
                key={m.id}
                type="button"
                title={tp("topSellersLabel")}
                onClick={() => void addMedicineToCart(m)}
                className="inline-flex h-9 max-w-[11rem] items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium transition-colors hover:bg-muted active:scale-95"
              >
                <Zap className="size-3.5 shrink-0 text-warning" strokeWidth={1.75} />
                <span className="truncate">{m.name}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={holdCurrentBill}
              disabled={cart.length === 0}
              title={tc("holdBillHint")}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium transition-colors hover:bg-muted active:scale-95 disabled:opacity-40"
            >
              <PauseCircle className="size-3.5" strokeWidth={1.75} />
              {tp("chipHold")}
              <kbd className="hidden rounded border border-border px-1 font-mono text-[0.5625rem] sm:inline">Alt+H</kbd>
            </button>
            <HeldBillsMenu
              bills={heldBills.map((b) => ({
                id: b.id,
                label: b.label,
                heldAt: b.heldAt,
                itemCount: b.cart.length,
                total: b.total,
              }))}
              onResume={resumeHeldBill}
              onDiscard={discardHeldBill}
            />
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title={t("shortcutsTitle")}
              className="ml-auto hidden size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted sm:inline-flex"
            >
              <Keyboard className="size-4" strokeWidth={1.75} />
            </button>
          </div>

        <BarcodeScannerDialog
          open={scannerOpen}
          onOpenChange={setScannerOpen}
          onScan={(value) => handleBarcodeScanned(value, "camera")}
          continuous
          onUnknown={(value) => {
            setScannerOpen(false);
            setUnknownBarcode(value);
          }}
          title={t("scanBarcode")}
          hint={t("scanBarcodeDescription")}
          permissionDeniedMessage={t("cameraPermissionDenied")}
          unavailableMessage={t("cameraUnavailable")}
          insecureContextMessage={t("cameraRequiresHttps")}
        />

        <p className="hidden text-xs text-muted-foreground sm:block">{t("searchHelp")}</p>
        </section>

        {/* Customer + prescribing doctor */}
        <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-4">
          <SearchableCustomerSelect
            id="customer-select-trigger"
            customers={customerList}
            value={customerId}
            onValueChange={setCustomerId}
            placeholder={tp("walkInCash")}
            searchPlaceholder={t("customerSearchPlaceholder")}
            noResultsText={t("customerNoResults")}
            keepTypingText={(shown, total) => t("customerKeepTyping", { shown, total })}
            addNewLabel={
              <>
                <Plus className="h-3.5 w-3.5" />
                {t("addNewCustomer")}
              </>
            }
            onAddNew={() => setAddCustomerOpen(true)}
          />
          {selectedCustomer ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 text-xs text-muted-foreground tabular-nums">
              {selectedCustomer.phone ? <span>{selectedCustomer.phone}</span> : null}
              {khataBalance > 0 ? (
                <span className={cn("font-medium", udhaarAfter?.hasLimit && khataBalance >= Number(selectedCustomer.credit_limit) ? "text-destructive" : "text-warning")}>
                  {tp("khataLine", { amount: formatCurrency(khataBalance) })}
                </span>
              ) : null}
            </p>
          ) : null}
          {selectedCustomer && cart.length === 0 ? (
            <Button type="button" variant="outline" size="sm" className="self-start" loading={repeatingLast} disabled={repeatingLast} onClick={() => void repeatLastBill()}>
              <RotateCcw className="size-3.5" />
              {tp("repeatLastBill")}
            </Button>
          ) : null}
          {selectedCustomer && buildCustomerAlertText(selectedCustomer, { allergies: tcp("allergies"), conditions: tcp("conditions") }) ? (
            <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
              ⚠ {buildCustomerAlertText(selectedCustomer, { allergies: tcp("allergies"), conditions: tcp("conditions") })}
            </p>
          ) : null}
        </section>

        {requiresPrescription ? (
          <ScheduleH1DoctorStrip storeId={storeId} doctorName={doctorName} doctorRegNo={doctorRegNo} onPick={pickDoctor} />
        ) : null}

        {/* Zone 2: the cart */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              {tp("cartTitle")}
              {cart.length > 0 ? (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-medium tabular-nums text-primary">{cart.length}</span>
              ) : null}
            </h2>
            {cart.length > 0 ? (
              <button type="button" onClick={clearCart} className="text-xs font-medium text-muted-foreground transition-colors hover:text-destructive">
                {tp("clearAll")}
              </button>
            ) : null}
          </div>

          {cart.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
              {cart.map((item) => (
                <CartItemRow
                  key={item.batchId}
                  item={item}
                  todayYmd={todayYmd}
                  canViewCost={canViewCost}
                  lastRate={lastRates.get(item.medicineId) ?? null}
                  oddQuantity={oddQuantity(item)}
                  onConfirmQuantity={() => setConfirmedQty((prev) => new Set(prev).add(`${item.batchId}:${item.quantity}`))}
                  onQuantity={(next) => updateItem(item.batchId, "quantity", next)}
                  onFree={(next) => updateItem(item.batchId, "freeQuantity", next)}
                  onDiscount={(next) => updateItem(item.batchId, "discountPercent", next)}
                  onRate={(next) => updateItem(item.batchId, "unitPrice", next)}
                  onRemove={() => removeItem(item.batchId)}
                  onChangeBatch={() => {
                    setBatchSheetFor(item.batchId);
                    void loadBatchOptionsForMedicine(item.medicineId);
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-10 text-center">
              <p className="text-sm font-medium">{tp("cartEmptyTitle")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{tp("cartEmptyHint")}</p>
            </div>
          )}
        </section>

        {requiresPrescription ? (
          <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3 sm:p-4">
            <Label htmlFor="prescriptionNote">{t("prescriptionNote")}</Label>
            <Textarea
              id="prescriptionNote"
              value={prescriptionNote}
              onChange={(event) => setPrescriptionNote(event.target.value)}
              placeholder={t("prescriptionNotePlaceholder")}
              className="min-h-24"
            />
          </div>
        ) : null}

        {/* Doctor details matter for Schedule H/H1/X lines; for everything else
            they're optional clutter, so they sit behind a one-tap link. */}
        {!requiresPrescription && !showDoctorFields && !doctorName && !doctorRegNo ? (
          <button
            type="button"
            onClick={() => setShowDoctorFields(true)}
            className="self-start text-xs font-medium text-primary hover:underline"
          >
            + {t("prescribingDoctor")}
          </button>
        ) : (
        <div className={cn(
          "grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border transition-colors rounded-lg p-2.5",
          requiresPrescription ? "border-amber-500/40 bg-amber-500/5 dark:bg-amber-950/20" : ""
        )}>
          {requiresPrescription ? (
            <div className="sm:col-span-2 text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1">
              <span>⚠️ Cart contains Schedule H/H1/X drugs requiring prescription doctor details:</span>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="doctorName" className={cn("text-xs font-medium", requiresPrescription ? "text-foreground font-semibold" : "text-muted-foreground")}>
              {t("prescribingDoctor")} {requiresPrescription ? <span className="text-destructive">*</span> : null}
            </Label>
            <Input
              id="doctorName"
              type="text"
              placeholder={t("doctorNamePlaceholder")}
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="doctorRegNo" className="text-xs font-medium text-muted-foreground">{t("doctorRegNo")}</Label>
            <Input
              id="doctorRegNo"
              type="text"
              placeholder={t("doctorRegNoPlaceholder")}
              value={doctorRegNo}
              onChange={(e) => setDoctorRegNo(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
        </div>
        )}
      </div>

      {/* Zone 2 (cont.): payment. Sticks beside the cart on a wide screen. */}
      <div className="flex min-w-0 flex-col gap-3.5 lg:sticky lg:top-4 lg:self-start">
        <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-4">
          <PaymentModeDeck
            mode={paymentMode}
            split={isSplit}
            onSplitSelect={() => {
              setIsSplit(true);
              setPaymentMode("upi");
              setAmountPaidTouched(false);
            }}
            onModeChange={(mode) => {
              setIsSplit(false);
              setPaymentMode(mode);
              if (!amountPaidTouched) {
                setAmountPaid((mode === "credit" ? 0 : total).toFixed(2));
              }
            }}
            total={payable}
            subtotal={subtotal}
            discount={discount}
            roundOff={roundOffAmount}
            gstTotal={gstTotal}
            balanceDue={balanceDue}
            changeDue={changeDue}
            cartEmpty={cart.length === 0}
            // Before the cashier touches the amount, it must keep showing effectiveAmountPaid (the live-syncing total as
            // the cart changes); the raw string only starts tracking what is typed once touched. Binding to
            // effectiveAmountPaid unconditionally re-parses on every keystroke and eats a trailing "." or "0".
            tenderText={String(amountPaidTouched ? amountPaid : effectiveAmountPaid)}
            amountPaidTouched={amountPaidTouched}
            onTenderText={(value) => {
              setAmountPaidTouched(true);
              setAmountPaid(value);
            }}
            onTenderAmount={(value) => {
              setAmountPaidTouched(true);
              setAmountPaid(String(value));
            }}
            onTenderSync={() => {
              setAmountPaidTouched(false);
              setAmountPaid((paymentMode === "credit" ? 0 : total).toFixed(2));
            }}
            roundOffOn={roundOffOn}
            onRoundOffChange={changeRoundOff}
            splitCash={splitCash}
            onSplitCash={setSplitCash}
            splitInvalid={splitInvalid}
            hasQr={Boolean(paymentQr)}
            qrAmount={isSplit ? Math.max(0, round2(payable - splitCashNum)) : effectiveAmountPaid || payable}
            onShowQr={() => setQrOpen(true)}
            paymentReference={paymentReference}
            onReferenceChange={setPaymentReference}
            customer={selectedCustomer}
            onPickCustomer={() => document.getElementById("customer-select-trigger")?.focus()}
            discountValue={discountAmount}
            onDiscountChange={setDiscountAmount}
            discountError={discountMessage}
          />

          {canViewCost && belowCostSummary.count > 0 ? (
            <p className="flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive tabular-nums">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{tp("belowCostSummary", { count: belowCostSummary.count, loss: formatCurrency(belowCostSummary.totalLoss) })}</span>
            </p>
          ) : null}

          <Button
            id="checkout-btn"
            type="button"
            size="lg"
            disabled={checkoutDisabled}
            onClick={handleCheckout}
            className="hidden h-12 cursor-pointer gap-2 rounded-xl text-base font-semibold sm:inline-flex"
            loading={isPending}
          >
            <Zap className="size-4" strokeWidth={1.75} />
            {isPending ? t("processing") : t("completeSale")}
            <kbd className="hidden rounded border border-primary-foreground/40 px-1 font-mono text-[0.5625rem] font-normal xl:inline">Ctrl+Enter</kbd>
          </Button>
        </section>
      </div>

      {/* Zone 3: the checkout dock (phones and upright tablets) */}
      {cart.length > 0 ? (
        <PosStickyDock
          itemCount={cart.length}
          total={payable}
          disabled={checkoutDisabled}
          pending={isPending}
          blockedReason={creditBlocked ? tp("creditNeedsCustomer") : null}
          onCheckout={handleCheckout}
        />
      ) : null}

      <BatchSwitcherSheet
        item={batchSheetItem}
        options={batchSheetItem ? batchOptionsByMedicine[batchSheetItem.medicineId] : undefined}
        todayYmd={todayYmd}
        onOpenChange={(open) => {
          if (!open) setBatchSheetFor(null);
        }}
        onSelect={(batchId) => batchSheetItem && switchCartItemBatch(batchSheetItem, batchId)}
      />

      <SaleSuccessSheet
        sale={completedSale}
        storeName={storeName}
        onOpenChange={(open) => {
          if (!open) startNextBill();
        }}
        onNext={startNextBill}
        onWhatsApp={() => {
          const sale = completedSale;
          if (!sale) return;
          setCompletedSale(null);
          setShareSale({
            saleId: sale.saleId,
            billNo: sale.billNo,
            customerName: sale.customerName ?? tp("walkIn"),
            customerPhone: sale.customerPhone,
            total: sale.total,
            saleDateLabel: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
          });
        }}
      />

      {paymentQr ? (
        <CheckoutQrDialog
          open={qrOpen}
          onOpenChange={setQrOpen}
          qr={paymentQr}
          amount={isSplit ? round2(Math.max(0, payable - splitCashNum)) : round2(effectiveAmountPaid || payable)}
          reference={paymentReference}
          onReferenceChange={setPaymentReference}
          onConfirm={handleCheckout}
          confirming={isPending}
        />
      ) : null}
      <CustomerFormDialog
        open={addCustomerOpen}
        onOpenChange={setAddCustomerOpen}
        onCreated={handleCustomerCreated}
        allowOpeningBalance={canSetOpeningBalance}
      />
      <SubstituteFinderDialog
        storeId={storeId}
        open={substituteOpen}
        onOpenChange={setSubstituteOpen}
        initialSalt={substituteInitialSalt}
        originalMedicineName={substituteOriginalName}
        onSelectSubstitute={addMedicineToCart}
      />
      <BillingShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
      />
      <LinkBarcodeDialog
        barcode={unknownBarcode}
        storeId={storeId}
        onClose={() => {
          setUnknownBarcode(null);
          setTimeout(focusSearchInput, 0);
        }}
        onLinked={(linked) => {
          setUnknownBarcode(null);
          // Re-run the scan: it now resolves, so the pack is billed right away.
          void handleBarcodeScanned(linked, "keyboard");
          setTimeout(focusSearchInput, 0);
        }}
        onAddNew={(unlinked) => {
          setUnknownBarcode(null);
          setAddMedicineBarcode(unlinked);
        }}
      />
      <MedicineFormDialog
        open={addMedicineBarcode !== null || addMedicineName !== null}
        onOpenChange={(next) => {
          if (!next) {
            setAddMedicineBarcode(null);
            setAddMedicineName(null);
          }
        }}
        initialBarcode={addMedicineBarcode ?? undefined}
        initialName={addMedicineName ?? undefined}
        onCreated={(created) => {
          setAddMedicineBarcode(null);
          setAddMedicineName(null);
          toast.success(t("newMedicineAddStock", { name: created.name }));
        }}
      />
      {shareSale ? (
        <InvoiceShareDialog
          key={shareSale.saleId}
          open
          onOpenChange={(next) => {
            if (!next) setShareSale(null);
          }}
          label="WhatsApp"
          {...shareSale}
        />
      ) : null}
    </div>
  );
}
