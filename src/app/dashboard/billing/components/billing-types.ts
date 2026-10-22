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
  unitPrice: number;
  gstPercent: number;
  prescriptionRequired: boolean;
};

export type BatchOption = {
  id: number;
  batch_no: string | null;
  expiry_date: string;
  quantity_on_hand: number;
  mrp: number | null;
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
