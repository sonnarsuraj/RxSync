"use client";

import { useMemo, useSyncExternalStore } from "react";

export type HeldBillSummary = {
  id: string;
  label: string;
  heldAt: string;
  total: number;
  itemCount: number;
  names: string[];
};

// Same key the billing counter writes (billing-client.tsx). Parked bills live on this device only.
const keyFor = (storeId: number) => `rxsync_held_bills:${storeId}`;

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("focus", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("focus", onChange);
  };
}

function parse(raw: string): HeldBillSummary[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter((b) => b && typeof b.id === "string")
      .map((b) => {
        const cart: { medicineName?: unknown; quantity?: unknown }[] = Array.isArray(b.cart) ? b.cart : [];
        return {
          id: b.id as string,
          label: typeof b.label === "string" ? b.label : "",
          heldAt: typeof b.heldAt === "string" ? b.heldAt : "",
          total: Number(b.total) || 0,
          itemCount: cart.length,
          names: cart.map((c) => String(c.medicineName ?? "")).filter(Boolean),
        };
      });
  } catch {
    return [];
  }
}

/** Parked bills for this store, read from the browser. Empty on the server and before the browser has been read. */
export function useHeldBills(storeId: number): HeldBillSummary[] {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(keyFor(storeId)) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  return useMemo(() => parse(raw), [raw]);
}
