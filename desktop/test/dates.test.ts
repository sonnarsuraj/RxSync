import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isExpiredIST, todayKeyIST } from '../src/shared/dates.ts';

describe('IST store-day helpers', () => {
  it('computes todayKeyIST across UTC midnight boundaries', () => {
    // 2026-12-10 18:00 UTC = 2026-12-10 23:30 IST
    const at2330Ist = new Date('2026-12-10T18:00:00.000Z');
    assert.equal(todayKeyIST(at2330Ist), '2026-12-10');

    // 2026-12-10 19:00 UTC = 2026-12-11 00:30 IST
    const at0030Ist = new Date('2026-12-10T19:00:00.000Z');
    assert.equal(todayKeyIST(at0030Ist), '2026-12-11');
  });

  it('marks batches expired strictly before todayKeyIST', () => {
    // At 00:30 IST on 2026-12-11, a batch expiring 2026-12-10 is expired,
    // while a batch expiring 2026-12-11 is still valid.
    const at0030Ist = new Date('2026-12-10T19:00:00.000Z');
    assert.equal(isExpiredIST('2026-12-10', at0030Ist), true);
    assert.equal(isExpiredIST('2026-12-11', at0030Ist), false);
  });
});
