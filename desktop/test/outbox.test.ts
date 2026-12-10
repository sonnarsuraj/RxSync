import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getBackoffDelayMs,
  pickNextSendableBill,
  type OutboxRecordLike,
} from '../src/shared/outbox-logic.ts';

describe('outbox sender & crash resilience logic', () => {
  it('uses 5s -> 30s -> 2m -> 5m backoff schedule', () => {
    assert.equal(getBackoffDelayMs(0), 5_000);
    assert.equal(getBackoffDelayMs(1), 5_000);
    assert.equal(getBackoffDelayMs(2), 30_000);
    assert.equal(getBackoffDelayMs(3), 120_000);
    assert.equal(getBackoffDelayMs(4), 300_000);
    assert.equal(getBackoffDelayMs(9), 300_000);
  });

  it('keeps unsent bills after a simulated crash and sends oldest first, skipping rejected bills', () => {
    // Simulate a bill saved to outbox before an app crash (sentAt === null)
    const afterRestart: OutboxRecordLike[] = [
      {
        id: 'req-2',
        createdAt: '2026-12-10T10:02:00.000Z',
        attempts: 0,
        lastError: null,
        rejectedReason: null,
        sentAt: null,
      },
      {
        id: 'req-rejected',
        createdAt: '2026-12-10T10:00:00.000Z',
        attempts: 1,
        lastError: 'Below cost',
        rejectedReason: 'Staff cannot sell below cost',
        sentAt: null,
      },
      {
        id: 'req-1',
        createdAt: '2026-12-10T10:01:00.000Z',
        attempts: 1,
        lastError: 'Network timeout',
        rejectedReason: null,
        sentAt: null,
      },
    ];

    // After restart, req-1 (oldest non-rejected) is picked with the SAME id (clientRequestId)
    const next = pickNextSendableBill(afterRestart);
    assert.equal(next?.id, 'req-1');
  });
});
