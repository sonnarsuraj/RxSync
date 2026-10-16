"use client";

import { Fragment, useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown, Keyboard, PauseCircle, Plus, ScanLine, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { CustomerFormDialog } from "@/app/dashboard/customers/customer-form-dialog";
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
import { CheckoutQrDialog, type CheckoutPaymentQr } from "./checkout-qr-dialog";
import { createClient } from "@/lib/supabase/client";
import { cn, formatCurrency, formatStockWithPacks, round2 } from "@/lib/utils";

const NEW_CUSTOMER_VALUE = "__new__";

// Binding a number input's `value` straight to the clamped cart figure (the
// previous pattern here) fights the cashier mid-edit: clearing the field to
// retype "5" as "15" briefly computes Number("") === 0, so the DOM value
// snaps to "0" before the next digit lands, and digits can land in the
// wrong order. This keeps its own draft string as the source of truth for
// what's displayed while typing, and only re-syncs from the authoritative
// (possibly clamped, possibly externally-changed via a +1/-1 button) value
// once it actually differs — so external changes still show up immediately,
// but the user's own keystrokes are never overwritten out from under them.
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

function CartNumberInput({
  value,
  onCommit,
  ...inputProps
}: {
  value: number;
  onCommit: (next: number) => void;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onBlur">) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    // Deferred past a microtask boundary, not called synchronously in the
    // effect body — same react-hooks/set-state-in-effect fix already
    // established elsewhere in this codebase for this exact pattern.
    queueMicrotask(() => setDraft((prev) => (Number(prev) === value ? prev : String(value))));
  }, [value]);

  return (
    <Input
      {...inputProps}
      type="number"
      value={draft}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        if (raw === "") return; // let them clear it without forcing a 0 mid-edit
        const parsed = Number(raw);
        if (!Number.isNaN(parsed)) onCommit(parsed);
      }}
      onBlur={() => {
        if (draft === "" || Number.isNaN(Number(draft))) setDraft(String(value));
      }}
    />
  );
}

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
  secondary_pack_size?: number | null;
  secondary_unit_label?: string | null;
};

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

type PaymentMode = "cash" | "card" | "upi" | "credit";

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

type BatchOption = {
  id: number;
  batch_no: string | null;
  expiry_date: string;
  quantity_on_hand: number;
  mrp: number | null;
};

function getAvailableStock(medicine: SearchResult): number {
  const todayStr = new Date().toISOString().slice(0, 10);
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
  customers,
  initialCustomerId = null,
  canAddMedicine = false,
  repeatSale = null,
  paymentQr = null,
}: {
  storeId: number;
  customers: Customer[];
  initialCustomerId?: string | null;
  /** Owner / pharmacist only: the "not found" row offers to add the medicine. */
  canAddMedicine?: boolean;
  repeatSale?: RepeatSale | null;
  paymentQr?: CheckoutPaymentQr | null;
}) {
  const t = useTranslations("Billing");
  const tCommon = useTranslations("Common");
  const tc = useTranslations("Corrections");
  const router = useRouter();
  const supabase = createClient();
  const isMobile = useIsMobileDevice();

  const [query, setQuery] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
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
  }, []);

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
  }, []);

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
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  const [paymentReference, setPaymentReference] = useState("");
  const [qrOpen, setQrOpen] = useState(false);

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

  function handleCustomerCreated(customer: { id: number; name: string; phone: string | null }) {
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
      .select("id, name, generic_name, company, unit_label, selling_price, gst_percent, prescription_required, barcode, secondary_pack_size, secondary_unit_label, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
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

      // Alt+H to hold (park) the current bill
      if (e.altKey && (e.key === "h" || e.key === "H")) {
        e.preventDefault();
        holdBillRef.current();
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
    const todayStr = new Date().toISOString().slice(0, 10);
    const { data: batches, error } = await supabase
      .from("medicine_batches")
      .select("id, batch_no, expiry_date, quantity_on_hand, mrp")
      .eq("medicine_id", medicine.id)
      .gt("quantity_on_hand", 0)
      .gte("expiry_date", todayStr)
      .order("expiry_date", { ascending: true })
      .limit(50);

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
          secondaryPackSize: medicine.secondary_pack_size,
          secondaryUnitLabel: medicine.secondary_unit_label,
          batchId: chosen.id,
          availableQty: chosen.quantity_on_hand,
          expiryDate: chosen.expiry_date,
          quantity: 1,
          freeQuantity: 0,
          mrp: Number(chosen.mrp ?? medicine.selling_price),
          discountPercent: 0,
          unitPrice: Number(medicine.selling_price),
          gstPercent: Number(medicine.gst_percent),
          prescriptionRequired: medicine.prescription_required,
        },
      ];
    });

    setQuery("");
    setResults([]);
    setIsFocused(false);
    return true;
  }

  async function loadBatchOptionsForMedicine(medicineId: number) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from("medicine_batches")
      .select("id, batch_no, expiry_date, quantity_on_hand, mrp")
      .eq("medicine_id", medicineId)
      .gt("quantity_on_hand", 0)
      .gte("expiry_date", todayStr)
      .order("expiry_date", { ascending: true });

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
          expiryDate: target.expiry_date,
          availableQty: target.quantity_on_hand,
          mrp: Number(target.mrp ?? item.mrp),
          quantity: clampedQty,
          freeQuantity: clampedFree,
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
      .select("id, name, generic_name, company, unit_label, selling_price, gst_percent, prescription_required, barcode, secondary_pack_size, secondary_unit_label, medicine_batches(id, batch_no, quantity_on_hand, expiry_date, mrp)")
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
        return next;
      }),
    );
  }

  function removeItem(batchId: number) {
    setCart((prev) => prev.filter((item) => item.batchId !== batchId));
  }

  const subtotal = cart.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0,
  );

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

  const total = Math.max(0, subtotal - discount);
  const maxDiscount = subtotal;

  // Mirrors the live cart total into a ref for the Alt+M keyboard shortcut
  // (registered once, needs the current total without re-registering the
  // listener every keystroke) — must run in an effect, not directly during
  // render (mutating a ref synchronously in the render body is a real React
  // anti-pattern flagged by react-hooks/refs, previously fixed this exact
  // way and since regressed back to a direct assignment).
  useEffect(() => {
    totalRef.current = total;
  }, [total]);

  const effectiveAmountPaid = amountPaidTouched
    ? parseFloat(amountPaid) || 0
    : paymentMode === "credit"
      ? 0
      : total;

  const balanceDue = paymentMode === "credit" ? total : Math.max(0, total - effectiveAmountPaid);
  const changeDue = paymentMode === "cash" ? Math.max(0, effectiveAmountPaid - total) : 0;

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
  });

  // Repeat bill: runs once, after both the saved cart and held bills have
  // been restored (so an in-progress bill can be held instead of lost).
  const repeatStartedRef = useRef(false);
  useEffect(() => {
    if (!repeatSale || !cartHydrated || !heldHydrated || repeatStartedRef.current) return;
    repeatStartedRef.current = true;
    void (async () => {
      const todayStr = new Date().toISOString().slice(0, 10);
      const { data: meds } = await supabase
        .from("medicines")
        .select("id, name, unit_label, selling_price, gst_percent, prescription_required, secondary_pack_size, secondary_unit_label, medicine_batches(id, quantity_on_hand, expiry_date, mrp)")
        .in("id", repeatSale.items.map((i) => i.medicineId))
        .eq("is_active", true);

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
          secondaryPackSize: med.secondary_pack_size,
          secondaryUnitLabel: med.secondary_unit_label,
          batchId: batch.id,
          availableQty: batch.quantity_on_hand,
          expiryDate: batch.expiry_date,
          quantity,
          freeQuantity: 0,
          mrp: Number(batch.mrp ?? med.selling_price),
          discountPercent: 0,
          unitPrice: Number(med.selling_price),
          gstPercent: Number(med.gst_percent),
          prescriptionRequired: med.prescription_required,
        });
      }

      if (newCart.length === 0) {
        toast.error(tc("repeatNothingInStock"));
      } else {
        if (cart.length > 0) {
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
      // Drop ?repeat= so a reload doesn't load the bill again.
      router.replace("/dashboard/billing");
    })();
    // Runs once per page load by design (guarded by repeatStartedRef); the
    // other values are read at that moment, not tracked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repeatSale, cartHydrated, heldHydrated]);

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

    if (requiresPrescription && !prescriptionNote.trim()) {
      toast.error(t("prescriptionRequiredError"));
      return;
    }

    startTransition(async () => {
      // In cash mode the amount box is the cash TENDERED (the screen shows
      // "change due"); the change goes back to the customer, so only up to the
      // bill total was paid. Saving the tendered amount recorded e.g. "paid
      // ₹1,987.20" on a ₹1,589.76 bill (INV-20260929-0001). UPI/card can't
      // overpay either.
      const paid = paymentMode === "credit" ? 0 : Math.min(effectiveAmountPaid, total);
      const payload = {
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
        };
        toast.error(t(errorKeys[result.error] ?? "saleFailed"));
        return;
      }

      if (typeof result.actualTotal === "number" && Math.abs(result.actualTotal - total) > 0.01) {
        toast.warning(t("priceChangedWarning", { amount: formatCurrency(result.actualTotal) }), {
          duration: 8000,
        });
      }

      const selCustomer = customerList.find((c) => String(c.id) === customerId);
      if (selCustomer?.phone) {
        const saleId = result.saleId as number;
        const billTotal = typeof result.actualTotal === "number" ? result.actualTotal : total;
        toast.success(t("saleCompleted"), {
          action: {
            label: "WhatsApp Bill",
            // Opens the invoice share dialog instead of a blank tab. The old code opened an empty tab, waited for
            // the PDF, then redirected it to WhatsApp: on phones that tab stayed blank (the browser won't hand a
            // background tab over to the WhatsApp app). The dialog makes the PDF, then WhatsApp opens from a fresh tap.
            onClick: () =>
              setShareSale({
                saleId,
                billNo: result.saleNumber ?? String(saleId),
                customerName: selCustomer.name,
                customerPhone: selCustomer.phone ?? null,
                total: Number(billTotal),
                saleDateLabel: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
              }),
          },
          cancel: {
            label: "Print Receipt",
            onClick: () => window.open(`/dashboard/sales/${result.saleId}/invoice/receipt`, "_blank"),
          },
          duration: 8000,
        });
      } else {
        // Thermal receipt is the primary action — the common at-counter
        // print (a 58/80mm roll), not the full A4 tax invoice.
        toast.success(t("saleCompleted"), {
          action: {
            label: "Print Receipt",
            onClick: () => window.open(`/dashboard/sales/${result.saleId}/invoice/receipt`, "_blank"),
          },
          cancel: {
            label: "A4 Invoice",
            onClick: () => window.open(`/dashboard/sales/${result.saleId}/invoice`, "_blank"),
          },
          duration: 5000,
        });
      }

      // Reset form state for fast repeated counter billing!
      resetBillForm();
      router.refresh();

      // Auto-focus search input immediately for the next customer
      setTimeout(() => {
        focusSearchInput();
      }, 150);
    });
  }

  const in30Days = new Date();
  in30Days.setDate(in30Days.getDate() + 30);

  // Batch/expiry picker, shared by the desktop cart table and the phone cards.
  const renderBatchSelect = (item: CartItem, isExpiringSoon: boolean) => (
        <Select
          value={String(item.batchId)}
          onValueChange={(value) => value && switchCartItemBatch(item, Number(value))}
          onOpenChange={(open) => {
            if (open) loadBatchOptionsForMedicine(item.medicineId);
          }}
        >
          <SelectTrigger
            size="sm"
            aria-label={`Change batch for ${item.medicineName}`}
            className={cn(
              "h-auto w-auto gap-1 border-none bg-transparent p-0 font-mono text-xs shadow-none hover:bg-muted/60",
              isExpiringSoon && "font-semibold text-destructive",
            )}
          >
            <SelectValue>{() => item.expiryDate}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              batchOptionsByMedicine[item.medicineId] ?? [
                {
                  id: item.batchId,
                  batch_no: null,
                  expiry_date: item.expiryDate,
                  quantity_on_hand: item.availableQty,
                  mrp: item.mrp,
                },
              ]
            ).map((b) => (
              <SelectItem key={b.id} value={String(b.id)}>
                {b.expiry_date}
                {b.batch_no ? ` · ${b.batch_no}` : ""} · {b.quantity_on_hand} {item.unitLabel}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
  );

  return (
    // pb-36 on phones: room for the sticky checkout bar (bottom-14) plus the bottom nav.
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.65fr_0.95fr] pb-36 sm:pb-0">
      {!online ? (
        <div role="status" className="col-span-full rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm font-medium text-warning">
          {t("connectionLostBanner")}
        </div>
      ) : null}
      <div className="rounded-lg border border-border bg-card text-card-foreground flex flex-col gap-4 p-4 sm:p-5">
        {/* Wrapping row, not a fixed side-by-side one: on a tablet with the sidebar open the
            buttons took nearly all the width and squeezed the search box to ~2 characters,
            so there was no usable way to add a medicine. The search box now always gets at
            least 16rem (or the full row) and the buttons drop below it when space is tight. */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            ref={searchBoxRef}
            className="relative min-w-[min(100%,16rem)] flex-1 basis-64"
            onBlur={(event) => {
              // Keyboard users tabbing to another control: close. (Taps outside are handled by the pointerdown listener.)
              const next = event.relatedTarget as Node | null;
              if (next && !searchBoxRef.current?.contains(next)) setIsFocused(false);
            }}
          >
            <Input
              id="search-input"
              className="pr-10"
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

            {/* Browse: opens/closes the list with one clear tap, without raising the phone keyboard. */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={t("browseMedicines")}
              aria-expanded={isFocused}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setIsFocused((open) => !open)}
              className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted"
            >
              <ChevronDown className={cn("size-4 transition-transform", isFocused && "rotate-180")} />
            </button>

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

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={holdCurrentBill}
              disabled={cart.length === 0}
              title={tc("holdBillHint")}
              className="h-10 gap-1.5 text-xs font-semibold"
            >
              <PauseCircle className="h-3.5 w-3.5" />
              <span>{tc("holdBill")}</span>
              <kbd className="hidden rounded border border-border px-1 font-mono text-[0.5625rem] sm:inline">Alt+H</kbd>
            </Button>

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

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSubstituteInitialSalt("");
                setSubstituteOriginalName("");
                setSubstituteOpen(true);
              }}
              className="gap-1.5 border-emerald-600/30 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-400 dark:hover:bg-emerald-950/30 h-10 text-xs font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Salt Substitutes</span>
              <kbd className="hidden rounded border border-emerald-600/30 px-1 py-0.2 font-mono text-[0.5625rem] sm:inline">F4</kbd>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setShortcutsOpen(true)}
              title={t("shortcutsTitle")}
              className="hidden h-10 w-10 text-muted-foreground hover:text-foreground sm:inline-flex"
            >
              <Keyboard className="h-4 w-4" />
            </Button>

            {isMobile ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setScannerOpen(true)}
                title={t("scanBarcode")}
                className="h-10 w-10 border-emerald-600/30 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
              >
                <ScanLine className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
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

        <p className="text-xs text-muted-foreground">{t("searchHelp")}</p>

        {cart.length > 0 ? (
          <>
          {/* Phones AND tablets (below lg): one card per line. The 8-column table needs
              roughly 700px; with the sidebar open a tablet's content area is far narrower, so
              free qty, discount, price and Remove were pushed off-screen. */}
          <div className="flex flex-col gap-2 lg:hidden">
            {cart.map((item) => {
              const isExpiringSoon = new Date(item.expiryDate) <= in30Days;
              return (
                <div key={item.batchId} className="rounded-lg border border-border bg-background/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-tight">{item.medicineName}</p>
                      {item.prescriptionRequired ? (
                        <span className="text-[0.625rem] font-semibold uppercase tracking-wider text-destructive">
                          Prescription Required
                        </span>
                      ) : null}
                      <div className="mt-1 text-xs font-mono text-muted-foreground">
                        {renderBatchSelect(item, isExpiringSoon)}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeItem(item.batchId)}
                      className="h-8 shrink-0 px-2 text-destructive"
                    >
                      {t("remove")}
                    </Button>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <label className="flex flex-col gap-1 text-[0.625rem] font-medium uppercase text-muted-foreground">
                      {t("quantity")}
                      <CartNumberInput
                        min="1"
                        max={item.availableQty}
                        step="1"
                        inputMode="numeric"
                        value={item.quantity}
                        aria-label={`Quantity for ${item.medicineName}`}
                        onCommit={(next) => updateItem(item.batchId, "quantity", next)}
                        className="w-full"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[0.625rem] font-medium uppercase text-muted-foreground">
                      Free
                      <CartNumberInput
                        min="0"
                        max={item.availableQty - item.quantity}
                        step="1"
                        inputMode="numeric"
                        value={item.freeQuantity}
                        aria-label={`Free quantity — ${item.medicineName}`}
                        onCommit={(next) => updateItem(item.batchId, "freeQuantity", next)}
                        className="w-full"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[0.625rem] font-medium uppercase text-muted-foreground">
                      Disc %
                      <CartNumberInput
                        min="0"
                        max="100"
                        step="1"
                        inputMode="numeric"
                        value={item.discountPercent}
                        aria-label={`Discount percent — ${item.medicineName}`}
                        onCommit={(next) => updateItem(item.batchId, "discountPercent", next)}
                        className="w-full"
                      />
                    </label>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      {formatCurrency(item.unitPrice)} × {item.quantity}
                      {item.secondaryPackSize && item.secondaryUnitLabel ? (
                        <button
                          type="button"
                          onClick={() => updateItem(item.batchId, "quantity", item.quantity + item.secondaryPackSize!)}
                          className="ml-2 font-medium text-primary"
                        >
                          +1 {item.secondaryUnitLabel}
                        </button>
                      ) : null}
                    </span>
                    <span className="text-sm font-semibold">
                      {formatCurrency(item.quantity * item.unitPrice * (1 - item.discountPercent / 100))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden overflow-x-auto lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("medicine")}</TableHead>
                  <TableHead>{t("expiry")}</TableHead>
                  <TableHead className="w-24">{t("quantity")}</TableHead>
                  <TableHead className="w-20">Free Qty</TableHead>
                  <TableHead className="w-20">Disc %</TableHead>
                  <TableHead>{t("unitPrice")}</TableHead>
                  <TableHead>{t("lineTotal")}</TableHead>
                  <TableHead className="w-16"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cart.map((item) => {
                  const isExpiringSoon = new Date(item.expiryDate) <= in30Days;
                  return (
                    <TableRow key={item.batchId}>
                      <TableCell>
                        <p className="font-medium text-xs">{item.medicineName}</p>
                        {item.prescriptionRequired ? (
                          <span className="text-[0.625rem] font-semibold text-destructive uppercase tracking-wider">
                            Prescription Required
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {renderBatchSelect(item, isExpiringSoon)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <CartNumberInput
                            min="1"
                            max={item.availableQty}
                            step="1"
                            inputMode="numeric"
                            value={item.quantity}
                            aria-label={`Quantity for ${item.medicineName}`}
                            onCommit={(next) => updateItem(item.batchId, "quantity", next)}
                            className="w-20"
                          />
                          {item.secondaryPackSize && item.secondaryUnitLabel ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[0.65625rem] font-medium text-muted-foreground">
                                {(() => {
                                  const pack = item.secondaryPackSize!;
                                  const boxes = Math.floor(item.quantity / pack);
                                  const rem = item.quantity % pack;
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
                                  updateItem(item.batchId, "quantity", newQty);
                                }}
                                className="text-[0.625rem] text-primary hover:underline text-left font-medium cursor-pointer"
                                title={`Add +1 ${item.secondaryUnitLabel} (${item.secondaryPackSize} ${item.unitLabel})`}
                              >
                                +1 {item.secondaryUnitLabel}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <CartNumberInput
                          min="0"
                          max={item.availableQty - item.quantity}
                          step="1"
                          inputMode="numeric"
                          value={item.freeQuantity}
                          aria-label={`Free quantity — ${item.medicineName}`}
                          onCommit={(next) => updateItem(item.batchId, "freeQuantity", next)}
                          className="w-16"
                        />
                      </TableCell>
                      <TableCell>
                        <CartNumberInput
                          min="0"
                          max="100"
                          step="1"
                          inputMode="numeric"
                          value={item.discountPercent}
                          aria-label={`Discount percent — ${item.medicineName}`}
                          onCommit={(next) => updateItem(item.batchId, "discountPercent", next)}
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
          </>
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
                      ? "rounded-lg border border-primary bg-primary py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
                      : "rounded-lg border border-border bg-card py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent cursor-pointer"
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {paymentMode === "upi" || paymentMode === "card" ? (
            <div className="flex flex-col gap-2">
              {paymentMode === "upi" && paymentQr ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={cart.length === 0}
                  onClick={() => setQrOpen(true)}
                  className="h-10 cursor-pointer border-primary/40 font-semibold text-primary"
                >
                  {t("showQrToCustomer", { amount: formatCurrency(effectiveAmountPaid || total) })}
                </Button>
              ) : null}
              <Input
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value.slice(0, 40))}
                placeholder={paymentMode === "upi" ? t("upiRefPlaceholder") : t("cardRefPlaceholder")}
                autoComplete="off"
                className="h-9 text-sm"
              />
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="amountPaid">{t("amountPaid")}</Label>
              {amountPaidTouched ? (
                <button
                  type="button"
                  onClick={() => {
                    setAmountPaidTouched(false);
                    setAmountPaid((paymentMode === "credit" ? 0 : total).toFixed(2));
                  }}
                  className="text-[0.6875rem] font-semibold text-primary hover:underline cursor-pointer"
                >
                  ↻ Sync with Total
                </button>
              ) : null}
            </div>
            <Input
              id="amountPaid"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              // Before the cashier touches this field, it must keep showing
              // effectiveAmountPaid (the live-syncing total as the cart
              // changes) — amountPaid's raw string state only starts
              // tracking what's actually typed once touched. Binding
              // value to effectiveAmountPaid unconditionally (the bug this
              // replaces) re-parses and reformats on every keystroke,
              // silently eating a trailing "." or "0" the moment it's typed.
              value={amountPaidTouched ? amountPaid : effectiveAmountPaid}
              onChange={(event) => {
                setAmountPaidTouched(true);
                setAmountPaid(event.target.value);
              }}
              className="h-11 text-lg font-medium"
            />

          </div>

          <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-4 text-sm">
            {discount > 0 ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("subtotal")}</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("discount")}</span>
                  <span>-{formatCurrency(discount)}</span>
                </div>
              </>
            ) : null}
            <div className={cn("flex items-baseline justify-between", discount > 0 && "mt-1 border-t border-foreground/80 pt-2.5")}>
              <span className="text-sm font-semibold text-muted-foreground">{t("total")}</span>
              <span className="font-heading text-2xl font-bold">{formatCurrency(total)}</span>
            </div>
            {/* Selling prices already include GST — show it as contained in the
                total, not as a separate line that looked like it was added on. */}
            <p className="pb-1 text-right text-[0.6875rem] text-muted-foreground">
              {t("gstIncluded", { amount: formatCurrency(gstTotal) })}
            </p>
            {balanceDue > 0 ? (
              <div className="flex justify-between font-semibold text-warning">
                <span>{t("balanceDue")}</span>
                <span>{formatCurrency(balanceDue)}</span>
              </div>
            ) : null}
            {changeDue > 0 ? (
              <div className="mt-1 flex items-center justify-between rounded-md bg-success/15 px-3 py-2 text-success">
                <span className="text-sm font-semibold">{t("changeDue")}</span>
                <span className="font-heading text-xl font-bold">{formatCurrency(changeDue)}</span>
              </div>
            ) : null}
          </div>

          <Button
            id="checkout-btn"
            type="button"
            size="lg"
            disabled={cart.length === 0 || isPending}
            onClick={handleCheckout}
            className="h-12 text-base font-semibold cursor-pointer" loading={isPending}>
            {isPending ? t("processing") : t("completeSale")}
          </Button>

        </CardContent>
      </Card>

      {/* Floating Mobile Checkout Bar for fast mobile browser billing */}
      {cart.length > 0 ? (
        <div className="sm:hidden fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-0 right-0 z-40 flex items-center justify-between gap-2 border-t border-border bg-card/95 backdrop-blur-md px-3.5 py-2.5 shadow-2xl">
          <div className="flex flex-col min-w-0">
            <span className="text-[0.6875rem] text-muted-foreground flex items-center gap-1 truncate">
              <span>{t("itemsCount", { count: cart.length })}</span>
              <span>·</span>
              <span className="uppercase font-bold text-primary">{t(PAYMENT_MODE_LABEL_KEY[paymentMode])}</span>
            </span>
            <span className="text-lg font-bold font-heading text-emerald-700 dark:text-emerald-400 truncate">{formatCurrency(total)}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                document.getElementById("customer-select-trigger")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="h-9 px-2.5 text-xs font-semibold"
            >
              {t("modeAndParty")}
            </Button>
            <Button
              type="button"
              size="default"
              disabled={isPending}
              onClick={handleCheckout}
              className="h-9 font-semibold px-4 cursor-pointer" loading={isPending}>
              {isPending ? t("processing") : t("completeSale")}
            </Button>
          </div>
        </div>
      ) : null}

      {paymentQr ? (
        <CheckoutQrDialog
          open={qrOpen}
          onOpenChange={setQrOpen}
          qr={paymentQr}
          amount={round2(effectiveAmountPaid || total)}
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
