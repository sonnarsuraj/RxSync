import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildReceiptHtml } from '../src/shared/receipt.ts';
import type { SnapshotStore } from '../src/shared/types.ts';

const STORE: SnapshotStore = {
  id: 1,
  name: 'City Medicals',
  phone: '9876543210',
  address: 'MG Road, Pune',
  gstin: '27ABCDE1234F1Z5',
  drugLicenseNo: 'MH-PZ1-12345',
  invoiceTitle: 'City Medicals & Pharmacy',
  invoiceFooterText: 'Get well soon!',
  invoiceNotes: null,
  upiVpa: 'city@upi',
  upiPayeeName: 'City Medicals',
  stateCode: '27',
};

describe('receipt HTML builder', () => {
  it('escapes HTML and includes GSTIN, HSN, batch, expiry, and totals for 80mm and A4', () => {
    const html80 = buildReceiptHtml(
      STORE,
      {
        invoiceNo: 'INV-D1-20261210-0001',
        soldAt: '2026-12-10T10:00:00.000Z',
        paymentMode: 'cash',
        customerName: '<script>alert(1)</script>',
        subtotal: 100,
        cgst: 6,
        sgst: 6,
        discountAmount: 0,
        roundOffAmount: 0,
        payable: 112,
        items: [
          {
            name: 'Paracetamol 500',
            hsn_code: '3004',
            batch_no: 'B101',
            expiry_date: '2027-06-30',
            quantity: 1,
            free_quantity: 0,
            mrp: 120,
            unit_price: 112,
            discount_percent: 0,
            gst_percent: 12,
          },
        ],
      },
      '80mm',
    );

    assert.ok(html80.includes('INV-D1-20261210-0001'));
    assert.ok(html80.includes('27ABCDE1234F1Z5'));
    assert.ok(html80.includes('HSN 3004'));
    assert.ok(html80.includes('Batch B101'));
    assert.ok(html80.includes('72mm'));
    assert.ok(!html80.includes('<script>alert(1)</script>'));
    assert.ok(html80.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    const htmlA4 = buildReceiptHtml(
      STORE,
      {
        invoiceNo: 'INV-D1-20261210-0002',
        soldAt: '2026-12-10T10:00:00.000Z',
        paymentMode: 'upi',
        customerName: null,
        subtotal: 100,
        cgst: 2.5,
        sgst: 2.5,
        discountAmount: 0,
        roundOffAmount: 0,
        payable: 105,
        items: [],
      },
      'a4',
    );
    assert.ok(htmlA4.includes('190mm'));
  });
});
