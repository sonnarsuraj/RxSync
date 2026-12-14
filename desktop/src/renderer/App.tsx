import { useCallback, useEffect, useMemo, useState } from 'react';
import { FirstRunGuide } from './FirstRunGuide';
import {
  calculateBillTotals,
  capAtMrp,
  type PaymentMode,
} from '../shared/billing.ts';
import type {
  DesktopStatus,
  OfflineMedicineSearchResult,
  OfflineSnapshotSummary,
  OutboxBillSummary,
  PrinterInfo,
  PrinterSettings,
  RxDesktopBridge,
  SavedOfflineBillResult,
  SnapshotBatch,
  SnapshotCustomer,
  SnapshotMedicine,
} from '../shared/types.ts';

interface CartLine {
  medicine: SnapshotMedicine;
  batch: SnapshotBatch;
  quantity: number;
  freeQuantity: number;
  discountPercent: number;
  unitPrice: number;
}

function getBridge(): RxDesktopBridge {
  return (window as unknown as { rxDesktop: RxDesktopBridge }).rxDesktop;
}

function formatTimeIST(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function App() {
  const [status, setStatus] = useState<DesktopStatus>({
    online: false,
    pendingBills: 0,
    lastSnapshotAt: null,
  });
  const [summary, setSummary] = useState<OfflineSnapshotSummary | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<OfflineMedicineSearchResult[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customers, setCustomers] = useState<SnapshotCustomer[]>([]);
  const [selectedCustomer, setSelectedCustomer] =
    useState<SnapshotCustomer | null>(null);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [roundOff, setRoundOff] = useState(true);
  const [amountPaid, setAmountPaid] = useState('');
  const [prescriptionNote, setPrescriptionNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<SavedOfflineBillResult | null>(
    null,
  );
  const [pendingBills, setPendingBills] = useState<OutboxBillSummary[]>([]);
  const [inspectedBill, setInspectedBill] = useState<OutboxBillSummary | null>(
    null,
  );
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [printerSettings, setPrinterSettings] = useState<PrinterSettings>({
    printerName: null,
    paperSize: '80mm',
  });

  const reloadAll = useCallback(async () => {
    const bridge = getBridge();
    const [nextSummary, nextPending, nextMeds] = await Promise.all([
      bridge.getOfflineSnapshotSummary(),
      bridge.listPendingBills(),
      bridge.searchOfflineMedicines(query),
    ]);
    setSummary(nextSummary);
    setPendingBills(nextPending);
    setResults(nextMeds);
  }, [query]);

  useEffect(() => {
    const bridge = getBridge();
    void bridge.getStatus().then(setStatus);
    void reloadAll();
    const unsubscribe = bridge.onStatus((next) => {
      setStatus(next);
      void reloadAll();
    });
    return unsubscribe;
  }, [reloadAll]);

  useEffect(() => {
    let active = true;
    void getBridge()
      .searchOfflineMedicines(query)
      .then((rows) => {
        if (active) setResults(rows);
      });
    return () => {
      active = false;
    };
  }, [query]);

  useEffect(() => {
    let active = true;
    void getBridge()
      .searchOfflineCustomers(customerQuery)
      .then((rows) => {
        if (active) setCustomers(rows);
      });
    return () => {
      active = false;
    };
  }, [customerQuery]);

  const totals = useMemo(() => {
    const disc = Number(discountAmount) || 0;
    return calculateBillTotals(
      cart.map((c) => ({
        medicineId: c.medicine.id,
        batchId: c.batch.id,
        quantity: c.quantity,
        freeQuantity: c.freeQuantity,
        unitPrice: c.unitPrice,
        mrp: c.batch.mrp,
        discountPercent: c.discountPercent,
        gstPercent: c.medicine.gst_percent,
      })),
      disc,
      paymentMode,
      roundOff,
    );
  }, [cart, discountAmount, paymentMode, roundOff]);

  const anyRxRequired = useMemo(
    () => cart.some((c) => c.medicine.prescription_required),
    [cart],
  );

  function addToCart(med: SnapshotMedicine, batch: SnapshotBatch) {
    setErrorMsg(null);
    setLastSaved(null);
    setCart((prev) => {
      const idx = prev.findIndex(
        (l) => l.medicine.id === med.id && l.batch.id === batch.id,
      );
      if (idx >= 0) {
        const current = prev[idx];
        if (
          current.quantity + current.freeQuantity + 1 >
          batch.quantity_on_hand
        ) {
          setErrorMsg(
            `Only ${batch.quantity_on_hand} left in batch ${batch.batch_no}.`,
          );
          return prev;
        }
        const next = prev.slice();
        next[idx] = { ...current, quantity: current.quantity + 1 };
        return next;
      }
      if (batch.quantity_on_hand < 1) return prev;
      return [
        ...prev,
        {
          medicine: med,
          batch,
          quantity: 1,
          freeQuantity: 0,
          discountPercent: 0,
          unitPrice: capAtMrp(med.selling_price, batch.mrp),
        },
      ];
    });
  }

  async function handleSaveBill() {
    if (cart.length === 0 || saving) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      const paidVal =
        paymentMode === 'credit'
          ? Number(amountPaid) || 0
          : amountPaid.trim() === ''
            ? totals.payable
            : Number(amountPaid) || 0;

      const res = await getBridge().saveOfflineBill({
        customerId: selectedCustomer?.id ?? null,
        discountAmount: Number(discountAmount) || 0,
        paymentMode,
        amountPaid: paidVal,
        cashPortion: null,
        roundOff: paymentMode === 'cash' ? roundOff : false,
        prescriptionNote: prescriptionNote.trim() || null,
        doctorName: null,
        doctorRegNo: null,
        items: cart.map((c) => ({
          medicineId: c.medicine.id,
          batchId: c.batch.id,
          quantity: c.quantity,
          freeQuantity: c.freeQuantity,
          discountPercent: c.discountPercent,
          unitPrice: c.unitPrice,
        })),
      });

      setLastSaved(res);
      setCart([]);
      setSelectedCustomer(null);
      setCustomerQuery('');
      setDiscountAmount('0');
      setAmountPaid('');
      setPrescriptionNote('');
      await reloadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save bill.');
    } finally {
      setSaving(false);
    }
  }

  async function openPrinterSettings() {
    const bridge = getBridge();
    const [list, current] = await Promise.all([
      bridge.listPrinters(),
      bridge.getPrinterSettings(),
    ]);
    setPrinters(list);
    setPrinterSettings(current);
    setPrinterModalOpen(true);
  }

  async function handleSavePrinterSettings() {
    await getBridge().savePrinterSettings(printerSettings);
    setPrinterModalOpen(false);
  }

  async function handlePrintBill(clientRequestId: string) {
    setErrorMsg(null);
    try {
      await getBridge().printOfflineBill(clientRequestId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not print receipt.',
      );
    }
  }

  const bridge = getBridge();
  const locked = !summary?.hasSnapshot || summary.billingLockedReason !== null;

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <strong style={{ fontSize: 16 }}>
              {summary?.storeName ?? 'RxSync — Offline Counter'}
            </strong>
            <span
              className={`badge ${status.online ? 'badge-online' : 'badge-offline'}`}
            >
              {status.online
                ? status.pendingBills > 0
                  ? `Back online — sending ${status.pendingBills} bills…`
                  : 'All bills sent'
                : 'No internet — bills are saved on this computer'}
            </span>
          </div>
          <div className="muted" style={{ marginTop: 4 }}>
            {summary?.hasSnapshot
              ? `Data on this computer updated ${formatTimeIST(summary.snapshotAt)} · Bills waiting to send: ${pendingBills.length}`
              : 'Open RxSync once with internet to get started.'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn"
            onClick={() => void openPrinterSettings()}
          >
            Printer
          </button>
          {status.online ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void bridge.openOnlineSite()}
            >
              Return to website
            </button>
          ) : null}
        </div>
      </header>

      {!summary?.hasSnapshot ? (
        <FirstRunGuide
          online={status.online}
          onSignIn={() => void bridge.openOnlineSite()}
        />
      ) : locked ? (
        <div className="card">
          <h2 style={{ margin: '0 0 6px', fontSize: 16 }}>
            {!summary?.hasSnapshot
              ? 'Open RxSync once with internet to get started.'
              : 'Connect to the internet to continue.'}
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {!summary?.hasSnapshot
              ? 'Sign in while connected to download your medicines and stock.'
              : 'Offline billing is locked until RxSync checks your account online.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {lastSaved ? (
            <div
              className="alert-success"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>Saved bill {lastSaved.invoiceNo}</strong> · Total ₹
                {lastSaved.payable.toFixed(2)}. It will be sent automatically
                when internet returns.
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handlePrintBill(lastSaved.clientRequestId)}
              >
                Print receipt
              </button>
            </div>
          ) : null}

          {errorMsg ? <div className="alert-danger">{errorMsg}</div> : null}

          <div className="grid-2">
            {/* Left: Medicine search & batches */}
            <div className="card">
              <div style={{ marginBottom: 10 }}>
                <strong style={{ fontSize: 15 }}>Search Medicines</strong>
                <div className="muted">
                  Purchases, reports, accounts, settings, and team need
                  internet.
                </div>
              </div>
              <input
                type="search"
                className="search-input"
                placeholder="Search medicine name, generic, or barcode…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Price / GST</th>
                    <th>Stock</th>
                    <th>Batch (FEFO)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {results.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="muted">
                        No matching medicines found.
                      </td>
                    </tr>
                  ) : (
                    results.map(({ medicine, totalStock, batches }) => {
                      const first = batches[0];
                      return (
                        <tr key={medicine.id}>
                          <td>
                            <strong>{medicine.name}</strong>
                            {medicine.generic_name ? (
                              <div className="muted">
                                {medicine.generic_name}
                              </div>
                            ) : null}
                          </td>
                          <td>
                            ₹{Number(medicine.selling_price).toFixed(2)}
                            <div className="muted">
                              GST {medicine.gst_percent}%
                            </div>
                          </td>
                          <td>
                            <strong>{totalStock}</strong> {medicine.unit_label}
                          </td>
                          <td>
                            {first ? (
                              <>
                                {first.batch_no}
                                <div className="muted">
                                  Exp {first.expiry_date} · MRP ₹
                                  {Number(first.mrp).toFixed(2)}
                                </div>
                              </>
                            ) : (
                              <span className="muted">Out of stock</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={!first}
                              onClick={() =>
                                first && addToCart(medicine, first)
                              }
                            >
                              Add
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Right: Counter Bill Cart */}
            <div className="card">
              <strong style={{ fontSize: 15 }}>Counter Bill</strong>
              {cart.length === 0 ? (
                <p className="muted" style={{ marginTop: 12 }}>
                  Add medicines from the left to start a bill.
                </p>
              ) : (
                <>
                  <table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Free</th>
                        <th>Rate</th>
                        <th>Amt</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((line, i) => {
                        const amt =
                          line.quantity *
                          line.unitPrice *
                          (1 - line.discountPercent / 100);
                        return (
                          <tr key={`${line.medicine.id}-${line.batch.id}`}>
                            <td>
                              <strong>{line.medicine.name}</strong>
                              <div className="muted">
                                {line.batch.batch_no} · Max{' '}
                                {line.batch.quantity_on_hand}
                              </div>
                            </td>
                            <td>
                              <input
                                type="number"
                                min={1}
                                max={line.batch.quantity_on_hand}
                                className="input-num"
                                value={line.quantity}
                                onChange={(e) => {
                                  const q = Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  );
                                  setCart((prev) =>
                                    prev.map((p, idx) =>
                                      idx === i ? { ...p, quantity: q } : p,
                                    ),
                                  );
                                }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min={0}
                                className="input-num"
                                value={line.freeQuantity}
                                onChange={(e) => {
                                  const fq = Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  );
                                  setCart((prev) =>
                                    prev.map((p, idx) =>
                                      idx === i
                                        ? { ...p, freeQuantity: fq }
                                        : p,
                                    ),
                                  );
                                }}
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="0.01"
                                min={0.01}
                                className="input-num"
                                value={line.unitPrice}
                                onChange={(e) => {
                                  const rate = Number(e.target.value) || 0;
                                  setCart((prev) =>
                                    prev.map((p, idx) =>
                                      idx === i ? { ...p, unitPrice: rate } : p,
                                    ),
                                  );
                                }}
                              />
                            </td>
                            <td>₹{amt.toFixed(2)}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  setCart((prev) =>
                                    prev.filter((_, idx) => idx !== i),
                                  )
                                }
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
                    <div>
                      <div className="muted" style={{ marginBottom: 4 }}>
                        Customer (optional, required for Udhaar)
                      </div>
                      <input
                        type="search"
                        className="input"
                        placeholder={
                          selectedCustomer
                            ? `${selectedCustomer.name} (${selectedCustomer.phone ?? 'No phone'})`
                            : 'Search customer name or phone…'
                        }
                        value={customerQuery}
                        onChange={(e) => setCustomerQuery(e.target.value)}
                      />
                      {customerQuery.trim() !== '' ? (
                        <div
                          style={{
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            marginTop: 4,
                            maxHeight: 130,
                            overflow: 'auto',
                          }}
                        >
                          {customers.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              style={{
                                display: 'block',
                                width: '100%',
                                textAlign: 'left',
                                padding: '6px 10px',
                                border: 'none',
                                borderBottom: '1px solid var(--border)',
                                background: '#fff',
                                cursor: 'pointer',
                                fontSize: 12,
                              }}
                              onClick={() => {
                                setSelectedCustomer(c);
                                setCustomerQuery('');
                              }}
                            >
                              {c.name} {c.phone ? `· ${c.phone}` : ''}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {anyRxRequired ? (
                      <div>
                        <div className="muted" style={{ marginBottom: 4 }}>
                          Prescription note (required)
                        </div>
                        <input
                          type="text"
                          className="input"
                          placeholder="Doctor / prescription note"
                          value={prescriptionNote}
                          onChange={(e) => setPrescriptionNote(e.target.value)}
                        />
                      </div>
                    ) : null}

                    <div className="mode-row">
                      {(['cash', 'upi', 'card', 'credit'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`mode-btn ${paymentMode === m ? 'active' : ''}`}
                          onClick={() => setPaymentMode(m)}
                        >
                          {m === 'credit' ? 'Udhaar' : m.toUpperCase()}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 10 }}>
                      <div style={{ flex: 1 }}>
                        <div className="muted">Bill discount (₹)</div>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          className="input"
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(e.target.value)}
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div className="muted">Amount paid (₹)</div>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          className="input"
                          placeholder={totals.payable.toFixed(2)}
                          value={amountPaid}
                          onChange={(e) => setAmountPaid(e.target.value)}
                        />
                      </div>
                    </div>

                    {paymentMode === 'cash' ? (
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 12,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={roundOff}
                          onChange={(e) => setRoundOff(e.target.checked)}
                        />
                        Round cash total to nearest rupee
                      </label>
                    ) : null}

                    <div
                      style={{
                        borderTop: '1px solid var(--border)',
                        paddingTop: 10,
                        display: 'grid',
                        gap: 4,
                        fontSize: 13,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span className="muted">Subtotal + GST</span>
                        <span>
                          ₹{totals.subtotal.toFixed(2)} + ₹
                          {(totals.cgst + totals.sgst).toFixed(2)}
                        </span>
                      </div>
                      {totals.roundOff !== 0 ? (
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span className="muted">Round off</span>
                          <span>₹{totals.roundOff.toFixed(2)}</span>
                        </div>
                      ) : null}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 16,
                          fontWeight: 700,
                        }}
                      >
                        <span>Total</span>
                        <span>₹{totals.payable.toFixed(2)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving}
                      onClick={() => void handleSaveBill()}
                    >
                      {saving ? 'Saving bill…' : 'Save Bill'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Bills waiting to send */}
          {pendingBills.length > 0 ? (
            <div className="card">
              <strong style={{ fontSize: 15 }}>
                Bills waiting to send ({pendingBills.length})
              </strong>
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Time</th>
                    <th>Mode</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pendingBills.map((b) => (
                    <tr
                      key={b.id}
                      style={
                        b.rejectedReason
                          ? { background: '#fef2f2', color: '#991b1b' }
                          : undefined
                      }
                    >
                      <td>
                        <strong>{b.invoiceNo}</strong>
                        {b.customerName ? (
                          <div className="muted">{b.customerName}</div>
                        ) : null}
                      </td>
                      <td>{formatTimeIST(b.soldAt)}</td>
                      <td>{b.paymentMode.toUpperCase()}</td>
                      <td>₹{b.payable.toFixed(2)}</td>
                      <td>
                        {b.rejectedReason ? (
                          <span style={{ fontWeight: 600 }}>
                            Needs attention: {b.rejectedReason}
                          </span>
                        ) : b.lastError ? (
                          <span className="muted">Waiting ({b.lastError})</span>
                        ) : (
                          <span className="muted">Waiting for internet</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ marginRight: 6 }}
                          onClick={() => void handlePrintBill(b.id)}
                        >
                          Print
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setInspectedBill(b)}
                        >
                          Show bill
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}

      {printerModalOpen ? (
        <div
          className="modal-backdrop"
          onClick={() => setPrinterModalOpen(false)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <strong>Receipt Printer Settings</strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPrinterModalOpen(false)}
              >
                Close
              </button>
            </div>
            <div style={{ display: 'grid', gap: 12 }}>
              <div>
                <div className="muted" style={{ marginBottom: 4 }}>
                  Receipt printer
                </div>
                <select
                  className="input"
                  value={printerSettings.printerName ?? ''}
                  onChange={(e) =>
                    setPrinterSettings((s) => ({
                      ...s,
                      printerName: e.target.value || null,
                    }))
                  }
                >
                  <option value="">System print dialog</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                      {p.isDefault ? ' (Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="muted" style={{ marginBottom: 4 }}>
                  Paper layout
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(['80mm', 'a4'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`mode-btn ${printerSettings.paperSize === sz ? 'active' : ''}`}
                      onClick={() =>
                        setPrinterSettings((s) => ({ ...s, paperSize: sz }))
                      }
                    >
                      {sz === '80mm' ? '80 mm Thermal' : 'A4'}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSavePrinterSettings()}
              >
                Save printer settings
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {inspectedBill ? (
        <div className="modal-backdrop" onClick={() => setInspectedBill(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <strong>{inspectedBill.invoiceNo}</strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setInspectedBill(null)}
              >
                Close
              </button>
            </div>
            {inspectedBill.rejectedReason ? (
              <div className="alert-danger" style={{ marginTop: 10 }}>
                {inspectedBill.rejectedReason}
              </div>
            ) : null}
            <pre
              style={{
                marginTop: 12,
                padding: 10,
                background: '#f8fafc',
                borderRadius: 8,
                fontSize: 12,
                overflow: 'auto',
              }}
            >
              {JSON.stringify(JSON.parse(inspectedBill.payloadJson), null, 2)}
            </pre>
          </div>
        </div>
      ) : null}
    </div>
  );
}
