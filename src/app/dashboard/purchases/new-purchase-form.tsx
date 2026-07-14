"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { createPurchase } from "@/lib/actions/purchases";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { SupplierFormDialog } from "@/app/dashboard/suppliers/supplier-form-dialog";

const NEW_MEDICINE_VALUE = "__new__";
const NEW_SUPPLIER_VALUE = "__new__";

type Supplier = { id: number; name: string };
type Medicine = { id: number; name: string; unit_label: string };

type LineItem = {
  key: string;
  medicineId: string;
  batchNo: string;
  expiryDate: string;
  quantity: string;
  unitCost: string;
};

function emptyItem(): LineItem {
  return {
    key: crypto.randomUUID(),
    medicineId: "",
    batchNo: "",
    expiryDate: "",
    quantity: "",
    unitCost: "",
  };
}

export function NewPurchaseForm({
  suppliers,
  medicines,
}: {
  suppliers: Supplier[];
  medicines: Medicine[];
}) {
  const t = useTranslations("Purchases");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [items, setItems] = useState<LineItem[]>([emptyItem()]);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [medicineList, setMedicineList] = useState(medicines);
  const [addMedicineForKey, setAddMedicineForKey] = useState<string | null>(null);
  const [supplierList, setSupplierList] = useState(suppliers);
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);

  function handleMedicineCreated(medicine: { id: number; name: string; unit_label: string }) {
    setMedicineList((prev) => [...prev, medicine].sort((a, b) => a.name.localeCompare(b.name)));
    if (addMedicineForKey) {
      updateItem(addMedicineForKey, { medicineId: String(medicine.id) });
    }
    setAddMedicineForKey(null);
  }

  function handleSupplierCreated(supplier: { id: number; name: string }) {
    setSupplierList((prev) => [...prev, supplier].sort((a, b) => a.name.localeCompare(b.name)));
    setSupplierId(String(supplier.id));
    setAddSupplierOpen(false);
  }

  function updateItem(key: string, patch: Partial<LineItem>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }

  function removeItem(key: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((i) => i.key !== key) : prev));
  }

  const total = items.reduce((sum, i) => {
    const qty = Number(i.quantity) || 0;
    const cost = Number(i.unitCost) || 0;
    return sum + qty * cost;
  }, 0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!supplierId) {
      setError("errorSelectSupplier");
      return;
    }

    const parsedItems = items.map((i) => ({
      medicineId: Number(i.medicineId),
      batchNo: i.batchNo,
      expiryDate: i.expiryDate,
      quantity: Number(i.quantity),
      unitCost: Number(i.unitCost),
    }));

    if (
      parsedItems.some(
        (i) =>
          !i.medicineId ||
          !i.batchNo ||
          !i.expiryDate ||
          !i.quantity ||
          i.quantity < 1,
      )
    ) {
      setError("errorIncompleteItems");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    if (parsedItems.some((i) => i.expiryDate < today)) {
      setError("errorExpiredBatch");
      return;
    }

    startTransition(async () => {
      const result = await createPurchase({
        supplierId: Number(supplierId),
        invoiceNumber,
        purchaseDate,
        items: parsedItems,
      });
      if (result.error) {
        toast.error(result.error === "expiredBatch" ? t("errorExpiredBatch") : t("errorSaveFailed"));
        return;
      }
      toast.success(t("purchaseSaved"));
      router.push("/dashboard/purchases");
    });
  }

  return (
    <>
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label>{t("supplier")}</Label>
          <Select
            value={supplierId}
            onValueChange={(v) => {
              if (v === NEW_SUPPLIER_VALUE) {
                setAddSupplierOpen(true);
                return;
              }
              setSupplierId(v ?? "");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder={t("selectSupplier")}>
                {(value: string | null) =>
                  supplierList.find((s) => String(s.id) === value)?.name ?? t("selectSupplier")
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NEW_SUPPLIER_VALUE} className="font-medium text-primary">
                <Plus className="h-3.5 w-3.5" />
                {t("addNewSupplier")}
              </SelectItem>
              {supplierList.length > 0 ? <SelectSeparator /> : null}
              {supplierList.map((s) => (
                <SelectItem key={s.id} value={String(s.id)}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="invoiceNumber">{t("invoiceNumber")}</Label>
          <Input
            id="invoiceNumber"
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="purchaseDate">{t("purchaseDate")}</Label>
          <Input
            id="purchaseDate"
            type="date"
            value={purchaseDate}
            onChange={(e) => setPurchaseDate(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <Label>{t("items")}</Label>
        {items.map((item) => (
          <div
            key={item.key}
            className="grid grid-cols-1 items-end gap-2 rounded-md border p-3 sm:grid-cols-6"
          >
            <div className="flex flex-col gap-1 sm:col-span-2">
              <Label className="text-xs">{t("medicine")}</Label>
              <Select
                value={item.medicineId}
                onValueChange={(v) => {
                  if (v === NEW_MEDICINE_VALUE) {
                    setAddMedicineForKey(item.key);
                    return;
                  }
                  updateItem(item.key, { medicineId: v ?? "" });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("selectMedicine")}>
                    {(value: string | null) =>
                      medicineList.find((m) => String(m.id) === value)?.name ??
                      t("selectMedicine")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEW_MEDICINE_VALUE} className="font-medium text-primary">
                    <Plus className="h-3.5 w-3.5" />
                    {t("addNewMedicine")}
                  </SelectItem>
                  {medicineList.length > 0 ? <SelectSeparator /> : null}
                  {medicineList.map((m) => (
                    <SelectItem key={m.id} value={String(m.id)}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">{t("batchNo")}</Label>
              <Input
                value={item.batchNo}
                onChange={(e) => updateItem(item.key, { batchNo: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">{t("expiryDate")}</Label>
              <Input
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={item.expiryDate}
                onChange={(e) => updateItem(item.key, { expiryDate: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">{t("quantity")}</Label>
              <Input
                type="number"
                min="1"
                value={item.quantity}
                onChange={(e) => updateItem(item.key, { quantity: e.target.value })}
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <Label className="text-xs">{t("unitCost")}</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={item.unitCost}
                  onChange={(e) => updateItem(item.key, { unitCost: e.target.value })}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeItem(item.key)}
                disabled={items.length === 1}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() => setItems((prev) => [...prev, emptyItem()])}
          className="self-start"
        >
          {t("addItem")}
        </Button>
      </div>

      <div className="flex items-center justify-between border-t pt-4">
        <div className="text-lg font-semibold">
          {t("total")}: ₹{total.toFixed(2)}
        </div>
        <Button type="submit" disabled={isPending}>
          {isPending ? tCommon("loading") : t("savePurchase")}
        </Button>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {t(error)}
        </p>
      ) : null}
    </form>

    {/* Rendered outside the form above: a <button type="submit"> inside a
        nested dialog form would have its native submit swallowed by the
        outer form's React-tree event bubbling (portals bubble synthetic
        events through the React tree, not the DOM tree), even though the
        dialog is visually portaled elsewhere. */}
    <MedicineFormDialog
      open={addMedicineForKey !== null}
      onOpenChange={(open) => {
        if (!open) setAddMedicineForKey(null);
      }}
      onCreated={handleMedicineCreated}
    />
    <SupplierFormDialog
      open={addSupplierOpen}
      onOpenChange={setAddSupplierOpen}
      onCreated={handleSupplierCreated}
    />
    </>
  );
}
