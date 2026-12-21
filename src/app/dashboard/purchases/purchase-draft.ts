// A half-typed purchase, kept on this device so a reload (iPads drop background pages) doesn't lose a long bill.
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const keyFor = (storeId: number) => `rxsync_purchase_draft:${storeId}`;

export type StoredDraft<T> = { savedAt: number; data: T };

export function readPurchaseDraft<T>(storeId: number): StoredDraft<T> | null {
  try {
    const raw = localStorage.getItem(keyFor(storeId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as StoredDraft<T>;
    if (!draft?.data || !(Date.now() - draft.savedAt < MAX_AGE_MS)) {
      localStorage.removeItem(keyFor(storeId));
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

export function writePurchaseDraft<T>(storeId: number, data: T): void {
  try {
    localStorage.setItem(keyFor(storeId), JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    /* storage full or blocked: the form still works, it just isn't kept */
  }
}

export function clearPurchaseDraft(storeId: number): void {
  try {
    localStorage.removeItem(keyFor(storeId));
  } catch {
    /* nothing to clear */
  }
}
