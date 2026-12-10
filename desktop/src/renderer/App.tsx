import { useEffect, useState } from 'react';
import type {
  DesktopStatus,
  OfflineMedicineSearchResult,
  OfflineSnapshotSummary,
  RxDesktopBridge,
} from '../shared/types.ts';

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

  useEffect(() => {
    const bridge = getBridge();
    void bridge.getStatus().then(setStatus);
    void bridge.getOfflineSnapshotSummary().then(setSummary);
    const unsubscribe = bridge.onStatus((next) => {
      setStatus(next);
      void bridge.getOfflineSnapshotSummary().then(setSummary);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let active = true;
    const bridge = getBridge();
    void bridge.searchOfflineMedicines(query).then((rows) => {
      if (active) setResults(rows);
    });
    return () => {
      active = false;
    };
  }, [query, summary?.snapshotAt]);

  const bridge = getBridge();

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 16 }}>
              {summary?.storeName ?? 'RxSync — Offline Counter'}
            </strong>
            <span
              className={`badge ${status.online ? 'badge-online' : 'badge-offline'}`}
            >
              {status.online
                ? status.pendingBills > 0
                  ? `Back online — sending ${status.pendingBills} bills…`
                  : 'Back online'
                : 'No internet — bills are saved on this computer'}
            </span>
          </div>
          <div className="muted" style={{ marginTop: 4 }}>
            {summary?.hasSnapshot
              ? `Data on this computer updated ${formatTimeIST(summary.snapshotAt)} · ${summary.medicineCount} medicines · ${summary.batchCount} batches`
              : 'Open RxSync once with internet to get started.'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
        <div className="card">
          <h2 style={{ margin: '0 0 6px', fontSize: 16 }}>
            Open RxSync once with internet to get started.
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Sign in while connected to download your store&apos;s medicines and
            stock for offline counter use.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 15 }}>
                  Medicine Stock Lookup (Read-Only)
                </h2>
                <div className="muted">
                  Offline counter billing will be enabled in the next update.
                  Purchases, reports, accounts, settings, and team need
                  internet.
                </div>
              </div>
            </div>

            <input
              type="search"
              className="search-input"
              placeholder="Search medicine name, generic name, or barcode…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />

            <table>
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Price / GST</th>
                  <th>In Stock</th>
                  <th>Earliest Batch (FEFO)</th>
                </tr>
              </thead>
              <tbody>
                {results.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted">
                      No matching in-stock medicines found.
                    </td>
                  </tr>
                ) : (
                  results.map(({ medicine, totalStock, batches }) => {
                    const firstBatch = batches[0];
                    return (
                      <tr key={medicine.id}>
                        <td>
                          <strong>{medicine.name}</strong>
                          {medicine.generic_name ? (
                            <div className="muted">{medicine.generic_name}</div>
                          ) : null}
                          {medicine.drug_schedule ? (
                            <div className="muted">
                              Schedule {medicine.drug_schedule}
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
                          {firstBatch ? (
                            <>
                              {firstBatch.batch_no} · Exp{' '}
                              {firstBatch.expiry_date}
                              <div className="muted">
                                MRP ₹{Number(firstBatch.mrp).toFixed(2)} (
                                {batches.length} batch
                                {batches.length === 1 ? '' : 'es'})
                              </div>
                            </>
                          ) : (
                            <span className="muted">Out of stock</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
