import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FirstRunGuide } from './FirstRunGuide';
import { SetPinModal, WhoIsBilling } from './PinScreens';
import { LANGS, setLang, useErrorText, useLang, useT, type TKey } from './i18n';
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

/** What a saved bill looks like inside the waiting list (subset of the stored payload). */
interface StoredBillView {
  invoiceNo: string;
  customerName: string | null;
  paymentMode: PaymentMode;
  payable: number;
  items: {
    name: string;
    batch_no: string;
    expiry_date: string;
    quantity: number;
    free_quantity: number;
    unit_price: number;
  }[];
}

const MODE_KEY: Record<PaymentMode, TKey> = {
  cash: 'cash',
  upi: 'upi',
  card: 'card',
  credit: 'udhaar',
};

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
  const t = useT();
  const lang = useLang();
  const errText = useErrorText();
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
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [printerSettings, setPrinterSettings] = useState<PrinterSettings>({
    printerName: null,
    paperSize: '80mm',
  });
  const searchRef = useRef<HTMLInputElement>(null);

  const showError = useCallback(
    (err: unknown, fallback: string) =>
      setErrorMsg(errText(err instanceof Error ? err.message : fallback)),
    [errText],
  );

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

  /**
   * One more of this medicine: from the earliest-expiry batch that still has stock left after
   * what is already on the bill (the next batch once one runs out), like the website counter.
   */
  function addToCart(med: SnapshotMedicine, batches: SnapshotBatch[]) {
    setErrorMsg(null);
    setLastSaved(null);
    setCart((prev) => {
      const used = (batchId: number) =>
        prev
          .filter((l) => l.batch.id === batchId)
          .reduce((n, l) => n + l.quantity + l.freeQuantity, 0);
      const batch = batches.find((b) => used(b.id) < b.quantity_on_hand);
      if (!batch) {
        const total = batches.reduce((n, b) => n + b.quantity_on_hand, 0);
        setErrorMsg(t('onlyLeft', { n: total, name: med.name }));
        return prev;
      }
      const idx = prev.findIndex((l) => l.batch.id === batch.id);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = { ...prev[idx], quantity: prev[idx].quantity + 1 };
        return next;
      }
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
    searchRef.current?.focus();
  }

  /** Barcode scanners type the code and press Enter: add straight to the bill. */
  async function handleSearchEnter() {
    const code = query.trim();
    if (!code) return;
    const rows = await getBridge().searchOfflineMedicines(code);
    const exact = rows.find(
      (r) => r.medicine.barcode && r.medicine.barcode === code,
    );
    const pick = exact ?? (rows.length === 1 ? rows[0] : null);
    if (pick && pick.batches.length > 0) {
      addToCart(pick.medicine, pick.batches);
      setQuery('');
    }
  }

  function setLineQty(
    i: number,
    raw: string,
    field: 'quantity' | 'freeQuantity',
  ) {
    setCart((prev) =>
      prev.map((p, idx) => {
        if (idx !== i) return p;
        const min = field === 'quantity' ? 1 : 0;
        const other = field === 'quantity' ? p.freeQuantity : p.quantity;
        const max = Math.max(min, p.batch.quantity_on_hand - other);
        const v = Math.min(max, Math.max(min, Math.floor(Number(raw) || min)));
        return { ...p, [field]: v };
      }),
    );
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
      searchRef.current?.focus();
    } catch (err) {
      showError(err, 'Could not save bill.');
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
      showError(err, 'Could not print receipt.');
    }
  }

  async function switchPerson() {
    await getBridge().lockCashier();
    setCart([]);
    await reloadAll();
  }

  const bridge = getBridge();
  const locked = !summary?.hasSnapshot || summary.billingLockedReason !== null;
  const needsCashier = Boolean(
    summary?.hasSnapshot &&
    !locked &&
    summary.pinRequired &&
    !summary.activeCashierName,
  );
  const inspected: StoredBillView | null = inspectedBill
    ? (JSON.parse(inspectedBill.payloadJson) as StoredBillView)
    : null;

  return (
    <div className="shell" lang={lang}>
      <header className="topbar">
        <div>
          <div className="topbar-row">
            <strong style={{ fontSize: 16 }}>
              {summary?.storeName ?? t('title')}
            </strong>
            <span
              className={`badge ${status.online ? 'badge-online' : 'badge-offline'}`}
            >
              {status.online
                ? status.pendingBills > 0
                  ? t('sending', { n: status.pendingBills })
                  : t('allSent')
                : t('noInternet')}
            </span>
            {summary?.activeCashierName ? (
              <span className="badge badge-person">
                {t('billingAs', { name: summary.activeCashierName })}
              </span>
            ) : null}
          </div>
          {summary?.hasSnapshot ? (
            <div className="muted" style={{ marginTop: 4 }}>
              {t('dataUpdated', {
                time: formatTimeIST(summary.snapshotAt),
                n: pendingBills.length,
              })}
            </div>
          ) : null}
        </div>

        <div className="topbar-actions">
          <div
            className="frg-langs frg-langs-inline"
            role="group"
            aria-label="Language"
          >
            {LANGS.map(([code, label]) => (
              <button
                key={code}
                type="button"
                className={`frg-lang ${lang === code ? 'frg-lang-on' : ''}`}
                onClick={() => setLang(code)}
              >
                {label}
              </button>
            ))}
          </div>
          {summary?.activeCashierName ? (
            <button
              type="button"
              className="btn"
              onClick={() => void switchPerson()}
            >
              {t('switchPerson')}
            </button>
          ) : null}
          {summary?.hasSnapshot ? (
            <button
              type="button"
              className="btn"
              onClick={() => setPinModalOpen(true)}
            >
              {t('offlinePin')}
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            onClick={() => void openPrinterSettings()}
          >
            {t('printer')}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void bridge.openAppSettings()}
          >
            {t('appSettings')}
          </button>
          {status.online ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void bridge.openOnlineSite()}
            >
              {t('backToWebsite')}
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
            {t('lockedTitle')}
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {summary.billingLockedReason === 'expired_72h'
              ? t('locked72')
              : t('lockedAccount')}
          </p>
        </div>
      ) : needsCashier ? (
        <WhoIsBilling onUnlocked={() => void reloadAll()} />
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {lastSaved ? (
            <div className="alert-success alert-row">
              <div>
                {t('savedBill', {
                  no: lastSaved.invoiceNo,
                  amt: lastSaved.payable.toFixed(2),
                })}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handlePrintBill(lastSaved.clientRequestId)}
              >
                {t('printReceipt')}
              </button>
            </div>
          ) : null}

          {errorMsg ? <div className="alert-danger">{errorMsg}</div> : null}

          <div className="grid-2">
            {/* Left: medicine search */}
            <div className="card">
              <div style={{ marginBottom: 10 }}>
                <strong style={{ fontSize: 15 }}>{t('searchTitle')}</strong>
                <div className="muted">{t('needsInternet')}</div>
              </div>
              <input
                ref={searchRef}
                type="search"
                className="search-input"
                placeholder={t('searchPlaceholder')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearchEnter();
                  }
                }}
                autoFocus
              />
              <table>
                <thead>
                  <tr>
                    <th>{t('colMedicine')}</th>
                    <th>{t('colPrice')}</th>
                    <th>{t('colStock')}</th>
                    <th>{t('colBatch')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {results.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="muted">
                        {t('noMatch')}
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
                                  {t('exp')} {first.expiry_date} · MRP ₹
                                  {Number(first.mrp).toFixed(2)}
                                </div>
                              </>
                            ) : (
                              <span className="muted">{t('outOfStock')}</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={!first}
                              onClick={() => addToCart(medicine, batches)}
                            >
                              {t('add')}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Right: the bill */}
            <div className="card">
              <strong style={{ fontSize: 15 }}>{t('counterBill')}</strong>
              {cart.length === 0 ? (
                <p className="muted" style={{ marginTop: 12 }}>
                  {t('emptyBill')}
                </p>
              ) : (
                <>
                  <table>
                    <thead>
                      <tr>
                        <th>{t('colItem')}</th>
                        <th>{t('colQty')}</th>
                        <th>{t('colFree')}</th>
                        <th>{t('colRate')}</th>
                        <th>{t('colAmount')}</th>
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
                                {line.batch.batch_no} ·{' '}
                                {t('max', { n: line.batch.quantity_on_hand })}
                              </div>
                            </td>
                            <td>
                              <input
                                type="number"
                                min={1}
                                max={line.batch.quantity_on_hand}
                                className="input-num"
                                value={line.quantity}
                                onChange={(e) =>
                                  setLineQty(i, e.target.value, 'quantity')
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min={0}
                                className="input-num"
                                value={line.freeQuantity}
                                onChange={(e) =>
                                  setLineQty(i, e.target.value, 'freeQuantity')
                                }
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
                                aria-label="Remove"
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
                        {t('customerLabel')}
                      </div>
                      {selectedCustomer ? (
                        <div className="chip-row">
                          <span className="chip">
                            {selectedCustomer.name} ·{' '}
                            {selectedCustomer.phone ?? t('noPhone')}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setSelectedCustomer(null)}
                          >
                            {t('removeCustomer')}
                          </button>
                        </div>
                      ) : (
                        <input
                          type="search"
                          className="input"
                          placeholder={t('customerPlaceholder')}
                          value={customerQuery}
                          onChange={(e) => setCustomerQuery(e.target.value)}
                        />
                      )}
                      {!selectedCustomer && customerQuery.trim() !== '' ? (
                        <div className="pick-list">
                          {customers.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className="pick-item"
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
                          {t('rxLabel')}
                        </div>
                        <input
                          type="text"
                          className="input"
                          placeholder={t('rxPlaceholder')}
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
                          {t(MODE_KEY[m])}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 10 }}>
                      <div style={{ flex: 1 }}>
                        <div className="muted">{t('discount')}</div>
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
                        <div className="muted">{t('amountPaid')}</div>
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
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={roundOff}
                          onChange={(e) => setRoundOff(e.target.checked)}
                        />
                        {t('roundCash')}
                      </label>
                    ) : null}

                    <div className="totals">
                      <div className="totals-row">
                        <span className="muted">{t('subtotalGst')}</span>
                        <span>
                          ₹{totals.subtotal.toFixed(2)} + ₹
                          {(totals.cgst + totals.sgst).toFixed(2)}
                        </span>
                      </div>
                      {totals.roundOff !== 0 ? (
                        <div className="totals-row">
                          <span className="muted">{t('roundOff')}</span>
                          <span>₹{totals.roundOff.toFixed(2)}</span>
                        </div>
                      ) : null}
                      <div className="totals-row totals-grand">
                        <span>{t('total')}</span>
                        <span>₹{totals.payable.toFixed(2)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saving}
                      onClick={() => void handleSaveBill()}
                    >
                      {saving ? t('savingBill') : t('saveBill')}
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
                {t('waitingTitle', { n: pendingBills.length })}
              </strong>
              <table>
                <thead>
                  <tr>
                    <th>{t('colInvoice')}</th>
                    <th>{t('colTime')}</th>
                    <th>{t('colMode')}</th>
                    <th>{t('total')}</th>
                    <th>{t('colStatus')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pendingBills.map((b) => (
                    <tr
                      key={b.id}
                      className={b.rejectedReason ? 'row-refused' : undefined}
                    >
                      <td>
                        <strong>{b.invoiceNo}</strong>
                        {b.customerName ? (
                          <div className="muted">{b.customerName}</div>
                        ) : null}
                      </td>
                      <td>{formatTimeIST(b.soldAt)}</td>
                      <td>
                        {t(MODE_KEY[b.paymentMode as PaymentMode] ?? 'cash')}
                      </td>
                      <td>₹{b.payable.toFixed(2)}</td>
                      <td>
                        {b.rejectedReason ? (
                          <span style={{ fontWeight: 600 }}>
                            {t('needsAttention', {
                              reason: errText(b.rejectedReason),
                            })}
                          </span>
                        ) : b.lastError ? (
                          <span className="muted">{t('willRetry')}</span>
                        ) : (
                          <span className="muted">{t('waitingInternet')}</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ marginRight: 6 }}
                          onClick={() => void handlePrintBill(b.id)}
                        >
                          {t('print')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setInspectedBill(b)}
                        >
                          {t('showBill')}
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
            <div className="modal-head">
              <strong>{t('printerTitle')}</strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPrinterModalOpen(false)}
              >
                {t('close')}
              </button>
            </div>
            <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
              <div>
                <div className="muted" style={{ marginBottom: 4 }}>
                  {t('printerLabel')}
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
                  <option value="">{t('systemDialog')}</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                      {p.isDefault ? t('defaultMark') : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="muted" style={{ marginBottom: 4 }}>
                  {t('paperSize')}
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
                      {sz === '80mm' ? t('thermal') : t('a4')}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSavePrinterSettings()}
              >
                {t('savePrinter')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pinModalOpen && summary?.hasSnapshot ? (
        <SetPinModal
          name={summary.userName ?? ''}
          online={status.online}
          onClose={() => {
            setPinModalOpen(false);
            void reloadAll();
          }}
        />
      ) : null}

      {inspectedBill && inspected ? (
        <div className="modal-backdrop" onClick={() => setInspectedBill(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong>{inspected.invoiceNo}</strong>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setInspectedBill(null)}
              >
                {t('close')}
              </button>
            </div>
            {inspectedBill.rejectedReason ? (
              <div className="alert-danger" style={{ marginTop: 10 }}>
                {errText(inspectedBill.rejectedReason)}
              </div>
            ) : null}
            <div className="muted" style={{ marginTop: 10 }}>
              {t('billCustomer')}: {inspected.customerName ?? t('walkIn')} ·{' '}
              {formatTimeIST(inspectedBill.soldAt)}
            </div>
            <table>
              <thead>
                <tr>
                  <th>{t('colItem')}</th>
                  <th>{t('colQty')}</th>
                  <th>{t('colRate')}</th>
                  <th>{t('colAmount')}</th>
                </tr>
              </thead>
              <tbody>
                {inspected.items.map((it, i) => (
                  <tr key={i}>
                    <td>
                      <strong>{it.name}</strong>
                      <div className="muted">
                        {it.batch_no} · {t('exp')} {it.expiry_date}
                      </div>
                    </td>
                    <td>
                      {it.quantity}
                      {it.free_quantity > 0
                        ? ` + ${it.free_quantity} ${t('colFree')}`
                        : ''}
                    </td>
                    <td>₹{Number(it.unit_price).toFixed(2)}</td>
                    <td>₹{(it.quantity * it.unit_price).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totals-row totals-grand" style={{ marginTop: 10 }}>
              <span>
                {t('billPaidBy', {
                  mode: t(MODE_KEY[inspected.paymentMode] ?? 'cash'),
                })}
              </span>
              <span>₹{Number(inspected.payable).toFixed(2)}</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
