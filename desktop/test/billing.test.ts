import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allocateDailySequence,
  calculateBillTotals,
  capAtMrp,
  formatOfflineInvoiceNo,
  pickFefoBatches,
  validateLineRate,
} from '../src/shared/billing.ts';
import type { SnapshotBatch } from '../src/shared/types.ts';

describe('offline billing rules (create_sale parity)', () => {
  it('caps selling price at batch MRP', () => {
    assert.equal(capAtMrp(120, 100), 100);
    assert.equal(capAtMrp(85, 100), 85);
    assert.equal(capAtMrp(85, 0), 85);
  });

  it('validates rate overrides (>0, <=MRP, staff below-cost guard)', () => {
    assert.equal(
      validateLineRate({
        rate: 0,
        mrp: 100,
        discountPercent: 0,
        purchasePrice: 60,
        canSellBelowCost: true,
      }).ok,
      false,
    );
    assert.equal(
      validateLineRate({
        rate: 105,
        mrp: 100,
        discountPercent: 0,
        purchasePrice: 60,
        canSellBelowCost: true,
      }).ok,
      false,
    );
    assert.equal(
      validateLineRate({
        rate: 55,
        mrp: 100,
        discountPercent: 0,
        purchasePrice: 60,
        canSellBelowCost: false,
      }).ok,
      false,
    );
    assert.equal(
      validateLineRate({
        rate: 55,
        mrp: 100,
        discountPercent: 0,
        purchasePrice: 60,
        canSellBelowCost: true,
      }).ok,
      true,
    );
  });

  it('picks FEFO batches and skips expired batches by India date (23:30 vs 00:30 IST)', () => {
    const batches: SnapshotBatch[] = [
      {
        id: 1,
        medicine_id: 10,
        batch_no: 'EXP-OLD',
        expiry_date: '2026-12-10',
        mrp: 100,
        purchase_price: 70,
        quantity_on_hand: 5,
      },
      {
        id: 2,
        medicine_id: 10,
        batch_no: 'B-FEB',
        expiry_date: '2027-02-01',
        mrp: 100,
        purchase_price: 70,
        quantity_on_hand: 3,
      },
      {
        id: 3,
        medicine_id: 10,
        batch_no: 'B-JAN',
        expiry_date: '2027-01-15',
        mrp: 100,
        purchase_price: 70,
        quantity_on_hand: 4,
      },
    ];

    // At 23:30 IST on 2026-12-10, EXP-OLD (2026-12-10) is NOT expired yet.
    const at2330 = new Date('2026-12-10T18:00:00.000Z');
    const res1 = pickFefoBatches(batches, 6, at2330);
    assert.equal(res1.shortQty, 0);
    assert.deepEqual(
      res1.allocations.map((a) => [a.batch.batch_no, a.qty]),
      [
        ['EXP-OLD', 5],
        ['B-JAN', 1],
      ],
    );

    // At 00:30 IST on 2026-12-11, EXP-OLD IS expired and must be skipped; B-JAN comes before B-FEB.
    const at0030 = new Date('2026-12-10T19:00:00.000Z');
    const res2 = pickFefoBatches(batches, 6, at0030);
    assert.equal(res2.shortQty, 0);
    assert.deepEqual(
      res2.allocations.map((a) => [a.batch.batch_no, a.qty]),
      [
        ['B-JAN', 4],
        ['B-FEB', 2],
      ],
    );
  });

  it('back-calculates GST-inclusive 5%, 12%, 18% and ignores free_quantity in revenue', () => {
    const totals5 = calculateBillTotals(
      [
        {
          medicineId: 1,
          batchId: 1,
          quantity: 2,
          freeQuantity: 1,
          unitPrice: 105,
          mrp: 105,
          discountPercent: 0,
          gstPercent: 5,
        },
      ],
      0,
      'cash',
      false,
    );
    // 2 * 105 = 210; taxable = 200; GST = 10 -> CGST 5, SGST 5
    assert.equal(totals5.total, 210);
    assert.equal(totals5.subtotal, 200);
    assert.equal(totals5.cgst, 5);
    assert.equal(totals5.sgst, 5);

    const totals12 = calculateBillTotals(
      [
        {
          medicineId: 2,
          batchId: 2,
          quantity: 1,
          freeQuantity: 0,
          unitPrice: 112,
          mrp: 112,
          discountPercent: 0,
          gstPercent: 12,
        },
      ],
      0,
      'upi',
      true, // roundCash ignored for non-cash
    );
    assert.equal(totals12.total, 112);
    assert.equal(totals12.subtotal, 100);
    assert.equal(totals12.cgst, 6);
    assert.equal(totals12.sgst, 6);
    assert.equal(totals12.roundOff, 0);

    const totals18 = calculateBillTotals(
      [
        {
          medicineId: 3,
          batchId: 3,
          quantity: 1,
          freeQuantity: 0,
          unitPrice: 118,
          mrp: 118,
          discountPercent: 0,
          gstPercent: 18,
        },
      ],
      0,
      'card',
      false,
    );
    assert.equal(totals18.total, 118);
    assert.equal(totals18.subtotal, 100);
    assert.equal(totals18.cgst, 9);
    assert.equal(totals18.sgst, 9);
  });

  it('resets daily offline invoice counter at India midnight and formats INV-D<n>-YYYYMMDD-NNNN', () => {
    const counters = new Map<string, number>();
    const day1 = new Date('2026-12-10T18:00:00.000Z'); // 23:30 IST
    const day2 = new Date('2026-12-10T19:00:00.000Z'); // 00:30 IST next day

    const s1 = allocateDailySequence(counters, day1);
    const s2 = allocateDailySequence(counters, day1);
    const s3 = allocateDailySequence(counters, day2);

    assert.equal(
      formatOfflineInvoiceNo(2, s1.dateIst, s1.seq),
      'INV-D2-20261210-0001',
    );
    assert.equal(
      formatOfflineInvoiceNo(2, s2.dateIst, s2.seq),
      'INV-D2-20261210-0002',
    );
    assert.equal(
      formatOfflineInvoiceNo(2, s3.dateIst, s3.seq),
      'INV-D2-20261211-0001',
    );
  });

  it('staff below-cost check uses the GST basis of the batch cost, like create_sale', () => {
    // Cost 100 without GST, 12% GST: rate 110 is 98.21 before GST, below cost.
    const base = {
      mrp: 200,
      discountPercent: 0,
      purchasePrice: 100,
      canSellBelowCost: false,
      gstPercent: 12,
    };
    assert.equal(
      validateLineRate({ ...base, rate: 110, costIncludesGst: false }).ok,
      false,
    );
    assert.equal(
      validateLineRate({ ...base, rate: 112, costIncludesGst: false }).ok,
      true,
    );
    // Cost already includes GST (or unknown): rate 110 is above cost.
    assert.equal(
      validateLineRate({ ...base, rate: 110, costIncludesGst: true }).ok,
      true,
    );
    assert.equal(validateLineRate({ ...base, rate: 110 }).ok, true);
    // Owner/pharmacist may sell below cost.
    assert.equal(
      validateLineRate({
        ...base,
        rate: 50,
        costIncludesGst: false,
        canSellBelowCost: true,
      }).ok,
      true,
    );
  });
});
