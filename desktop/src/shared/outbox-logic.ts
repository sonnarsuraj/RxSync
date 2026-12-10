export const BACKOFF_STEPS_MS = [5_000, 30_000, 120_000, 300_000] as const;

export function getBackoffDelayMs(attempts: number): number {
  if (attempts <= 0) return BACKOFF_STEPS_MS[0];
  const idx = Math.min(attempts - 1, BACKOFF_STEPS_MS.length - 1);
  return BACKOFF_STEPS_MS[idx];
}

export interface OutboxRecordLike {
  id: string;
  createdAt: string;
  attempts: number;
  lastError: string | null;
  rejectedReason: string | null;
  sentAt: string | null;
}

/**
 * Picks the next sendable bill from the outbox: oldest unsent, non-rejected bill.
 */
export function pickNextSendableBill<T extends OutboxRecordLike>(
  records: T[],
): T | null {
  const candidates = records
    .filter((r) => r.sentAt === null && r.rejectedReason === null)
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return candidates[0] ?? null;
}
