export type PaymentMode = "cash" | "card" | "upi" | "credit";

export type CartItem = {
  medicineId: number;
  medicineName: string;
  unitLabel: string;
  /** Where the medicine sits in the shop (rack / shelf), when the store has recorded it. */
  rackLocation?: string | null;
  secondaryPackSize?: number | null;
  secondaryUnitLabel?: string | null;
  batchId: number;
  /** Printed batch number, when known (carts saved before this was recorded do not have it). */
  batchNo?: string | null;
  availableQty: number;
  expiryDate: string;
  quantity: number;
  freeQuantity: number;
  mrp: number;
  discountPercent: number;
  /** The rate billed (GST inclusive). Starts at the medicine's price; the counter can change it, up to the batch MRP. */
  unitPrice: number;
  /** The medicine's own price when the line was added. A unitPrice that differs is sent to create_sale as this bill's
   *  rate; carts saved before this field existed have none and are billed at the medicine's price, as before. */
  listPrice?: number;
  gstPercent: number;
  prescriptionRequired: boolean;
  /** Batch net purchase price (incl. or excl. GST, see costIncludesGst); only populated for roles allowed to see cost. */
  purchasePrice?: number | null;
  /** Whether purchasePrice includes GST (from the batch's latest purchase bill); undefined until loaded. */
  costIncludesGst?: boolean;
};

export type BatchOption = {
  id: number;
  batch_no: string | null;
  expiry_date: string;
  quantity_on_hand: number;
  mrp: number | null;
  purchase_price?: number | null;
};

export type Customer = {
  /** Health notes from the customer profile; shown as an alert when the customer is picked. */
  allergies?: string | null;
  conditions?: string | null;
  id: number;
  name: string;
  phone: string | null;
  /** What they owe the store right now (negative = advance held). Loaded with the billing page. */
  credit_balance?: number | null;
  credit_limit?: number | null;
};
