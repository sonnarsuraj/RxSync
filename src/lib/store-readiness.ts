/**
 * Pure Store Readiness checklist builder for the owner dashboard.
 * Computes readiness ticks from parallel head/count queries.
 */

export type StoreReadinessInput = {
  hasGstinOrDl: boolean;
  hasAddress: boolean;
  hasPaperSizeChosen: boolean;
  stockedMedicineCount: number;
  missingPriceCount: number;
  supplierCount: number;
  staffCount: number;
  hasPhoneOrWhatsapp: boolean;
};

export type ReadinessItem = {
  id:
    | "storeDetails"
    | "invoicePaper"
    | "stockedMedicines"
    | "missingPrices"
    | "suppliersAdded"
    | "staffAccounts"
    | "contactBackup";
  done: boolean;
  href: string;
};

export function computeStoreReadiness(input: StoreReadinessInput): {
  items: ReadinessItem[];
  doneCount: number;
  totalCount: number;
  allDone: boolean;
} {
  const items: ReadinessItem[] = [
    {
      id: "storeDetails",
      done: input.hasGstinOrDl && input.hasAddress,
      href: "/dashboard/settings",
    },
    {
      id: "invoicePaper",
      done: input.hasPaperSizeChosen,
      href: "/dashboard/settings",
    },
    {
      id: "stockedMedicines",
      done: input.stockedMedicineCount >= 10,
      href: "/dashboard/inventory/opening-stock",
    },
    {
      id: "missingPrices",
      done: input.missingPriceCount === 0,
      href: "/dashboard/inventory",
    },
    {
      id: "suppliersAdded",
      done: input.supplierCount > 0,
      href: "/dashboard/suppliers",
    },
    {
      id: "staffAccounts",
      done: input.staffCount > 0,
      href: "/dashboard/settings",
    },
    {
      id: "contactBackup",
      done: input.hasPhoneOrWhatsapp,
      href: "/dashboard/settings",
    },
  ];

  const doneCount = items.filter((i) => i.done).length;
  return {
    items,
    doneCount,
    totalCount: items.length,
    allDone: doneCount === items.length,
  };
}
