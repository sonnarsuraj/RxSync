"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, ScanBarcode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { checkout } from "@/lib/actions/billing";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { CustomerFormDialog } from "@/app/dashboard/customers/customer-form-dialog";

const NEW_CUSTOMER_VALUE = "__new__";

type Customer = { id: number; name: string; phone: string | null };

type SearchResult = {
  id: number;
  name: string;
  unit_label: string;
  selling_price: number;
  gst_percent: number;
  prescription_required: boolean;
  barcode: string | null;
};

type CartItem = {
  medicineId: number;
  medicineName: string;
  unitLabel: string;
  batchId: number;
  availableQty: number;
  quantity: number;
  unitPrice: number;
  gstPercent: number;
  prescriptionRequired: boolean;
};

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
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerId, setCustomerId] = useState<string>("");
  const [customerList, setCustomerList] = useState(customers);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);

  function handleCustomerCreated(customer: { id: number; name: string; phone: string | null }) {
    setCustomerList((prev) => [...prev, customer].sort((a, b) => a.name.localeCompare(b.name)));
    setCustomerId(String(customer.id));
    setAddCustomerOpen(false);
  }
  const [discountAmount, setDiscountAmount] = useState("0");
  const [paymentMode, setPaymentMode] = useState<"cash" | "card" | "upi" | "credit">(
    "cash",
  );
  const [amountPaid, setAmountPaid] = useState("0");
  const [amountPaidTouched, setAmountPaidTouched] = useState(false);
  const [prescriptionNote, setPrescriptionNote] = useState("");
  const [isPending, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setResults([]);
      setSearching(false);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      const { data } = await supabase
        .from("medicines")
        .select("id, name, unit_label, selling_price, gst_percent, prescription_required, barcode")
        .eq("is_active", true)
        .ilike("name", `%${query}%`)
        .limit(8);
      setResults(data ?? []);
      setSearching(false);
      setHasSearched(true);
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function addMedicineToCart(medicine: SearchResult) {
    const { data: batch } = await supabase
      .from("medicine_batches")
      .select("id, expiry_date, quantity_on_hand")
      .eq("medicine_id", medicine.id)
      .gt("quantity_on_hand", 0)
      .order("expiry_date", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!batch) {
      toast.error(t("outOfStock", { name: medicine.name }));
      return;
    }

    setCart((prev) => {
      const existing = prev.find((i) => i.batchId === batch.id);
      if (existing) {
        return prev.map((i) =>
          i.batchId === batch.id
            ? { ...i, quantity: Math.min(i.quantity + 1, batch.quantity_on_hand) }
            : i,
        );
      }
      return [
        ...prev,
        {
          medicineId: medicine.id,
          medicineName: medicine.name,
          unitLabel: medicine.unit_label,
          batchId: batch.id,
          availableQty: batch.quantity_on_hand,
          quantity: 1,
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

  async function handleScanResult(barcode: string) {
    const { data: medicine } = await supabase
      .from("medicines")
      .select("id, name, unit_label, selling_price, gst_percent, prescription_required, barcode")
      .eq("barcode", barcode)
      .eq("is_active", true)
      .maybeSingle();

    if (!medicine) {
      toast.error(t("barcodeNotFound"));
      return;
    }
    addMedicineToCart(medicine);
  }

  function updateQuantity(batchId: number, quantity: number) {
    setCart((prev) =>
      prev.map((i) =>
        i.batchId === batchId
          ? { ...i, quantity: Math.max(1, Math.min(quantity, i.availableQty)) }
          : i,
      ),
    );
  }

  function removeItem(batchId: number) {
    setCart((prev) => prev.filter((i) => i.batchId !== batchId));
  }

  const subtotal = cart.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const gstTotal = cart.reduce(
    (sum, i) => sum + (i.quantity * i.unitPrice * i.gstPercent) / 100,
    0,
  );
  const discount = Number(discountAmount) || 0;
  const maxDiscount = subtotal + gstTotal;
  const total = Math.max(0, subtotal - discount + gstTotal);
  const requiresPrescription = cart.some((i) => i.prescriptionRequired);

  const autoAmountPaid = (paymentMode === "credit" ? 0 : total).toFixed(2);
  const [lastAutoAmount, setLastAutoAmount] = useState(autoAmountPaid);
  if (autoAmountPaid !== lastAutoAmount) {
    setLastAutoAmount(autoAmountPaid);
    if (!amountPaidTouched) {
      setAmountPaid(autoAmountPaid);
    }
  }

  function handleCheckout() {
    if (cart.length === 0) return;
    if (requiresPrescription && !prescriptionNote.trim()) {
      toast.error(t("prescriptionRequiredError"));
      return;
    }
    if (discount > maxDiscount) {
      toast.error(t("discountExceedsTotal"));
      return;
    }
    const paid = Number(amountPaid) || 0;
    if (paid < total && !customerId) {
      toast.error(t("customerRequiredForCredit"));
      return;
    }

    startTransition(async () => {
      const result = await checkout({
        storeId,
        customerId: customerId ? Number(customerId) : null,
        items: cart.map((i) => ({
          medicineId: i.medicineId,
          batchId: i.batchId,
          quantity: i.quantity,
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
        };
        toast.error(t(errorKeys[result.error] ?? "saleFailed"));
        return;
      }

      toast.success(t("saleCompleted"));
      setCart([]);
      setCustomerId("");
      setDiscountAmount("0");
      setPrescriptionNote("");
      setAmountPaidTouched(false);
      setPaymentMode("cash");
      router.refresh();
    });
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-4 lg:col-span-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Input
              placeholder={t("searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {searching || hasSearched ? (
              <Card className="absolute z-10 mt-1 w-full py-1">
                <CardContent className="flex flex-col gap-1 p-1">
                  {searching ? (
                    <p className="px-2 py-1.5 text-sm text-muted-foreground">
                      {tCommon("loading")}
                    </p>
                  ) : results.length === 0 ? (
                    <p className="px-2 py-1.5 text-sm text-muted-foreground">
                      {t("noSearchResults")}
                    </p>
                  ) : null}
                  {results.map((medicine) => (
                    <button
                      key={medicine.id}
                      type="button"
                      onClick={() => addMedicineToCart(medicine)}
                      className="flex items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                    >
                      <span>{medicine.name}</span>
                      <span className="text-muted-foreground">
                        ₹{medicine.selling_price}
                      </span>
                    </button>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </div>
          <Button type="button" variant="outline" onClick={() => setScannerOpen(true)}>
            <ScanBarcode className="h-4 w-4" />
          </Button>
        </div>

        {cart.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("medicine")}</TableHead>
                <TableHead>{t("quantity")}</TableHead>
                <TableHead>{t("unitPrice")}</TableHead>
                <TableHead>{t("lineTotal")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {cart.map((item) => (
                <TableRow key={item.batchId}>
                  <TableCell>
                    {item.medicineName}
                    {item.prescriptionRequired ? (
                      <span className="ml-1 text-xs text-destructive">Rx</span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="1"
                      max={item.availableQty}
                      value={item.quantity}
                      onChange={(e) =>
                        updateQuantity(item.batchId, Number(e.target.value))
                      }
                      className="w-20"
                    />
                    <span className="ml-1 text-xs text-muted-foreground">
                      {item.unitLabel}
                    </span>
                  </TableCell>
                  <TableCell>₹{item.unitPrice}</TableCell>
                  <TableCell>₹{(item.quantity * item.unitPrice).toFixed(2)}</TableCell>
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
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">{t("emptyCart")}</p>
        )}

        {requiresPrescription ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="prescriptionNote">{t("prescriptionNote")}</Label>
            <Textarea
              id="prescriptionNote"
              value={prescriptionNote}
              onChange={(e) => setPrescriptionNote(e.target.value)}
              placeholder={t("prescriptionNotePlaceholder")}
            />
          </div>
        ) : null}
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>{t("customer")}</Label>
            <Select
              value={customerId}
              onValueChange={(v) => {
                if (v === NEW_CUSTOMER_VALUE) {
                  setAddCustomerOpen(true);
                  return;
                }
                setCustomerId(v ?? "");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("walkInCustomer")}>
                  {(value: string | null) => {
                    const customer = customerList.find((c) => String(c.id) === value);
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
                {customerList.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.name} {c.phone ? `(${c.phone})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="discountAmount">{t("discount")}</Label>
            <Input
              id="discountAmount"
              type="number"
              min="0"
              max={maxDiscount}
              step="0.01"
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
            />
            {discount > maxDiscount ? (
              <p className="text-xs text-destructive">{t("discountExceedsTotal")}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label>{t("paymentMode")}</Label>
            <Select
              value={paymentMode}
              onValueChange={(v) => v && setPaymentMode(v as typeof paymentMode)}
            >
              <SelectTrigger>
                <SelectValue>
                  {() =>
                    ({
                      cash: t("paymentCash"),
                      card: t("paymentCard"),
                      upi: t("paymentUpi"),
                      credit: t("paymentCredit"),
                    })[paymentMode]
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">{t("paymentCash")}</SelectItem>
                <SelectItem value="card">{t("paymentCard")}</SelectItem>
                <SelectItem value="upi">{t("paymentUpi")}</SelectItem>
                <SelectItem value="credit">{t("paymentCredit")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="amountPaid">{t("amountPaid")}</Label>
            <Input
              id="amountPaid"
              type="number"
              min="0"
              step="0.01"
              value={amountPaid}
              onChange={(e) => {
                setAmountPaidTouched(true);
                setAmountPaid(e.target.value);
              }}
            />
          </div>

          <div className="flex flex-col gap-1 border-t pt-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("subtotal")}</span>
              <span>₹{subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("gst")}</span>
              <span>₹{gstTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("discount")}</span>
              <span>-₹{discount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-base font-semibold">
              <span>{t("total")}</span>
              <span>₹{total.toFixed(2)}</span>
            </div>
          </div>

          <Button
            type="button"
            size="lg"
            disabled={cart.length === 0 || isPending}
            onClick={handleCheckout}
          >
            {isPending ? t("processing") : t("completeSale")}
          </Button>
        </CardContent>
      </Card>

      <BarcodeScanner
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onScanResult={handleScanResult}
      />
      <CustomerFormDialog
        open={addCustomerOpen}
        onOpenChange={setAddCustomerOpen}
        onCreated={handleCustomerCreated}
      />
    </div>
  );
}
