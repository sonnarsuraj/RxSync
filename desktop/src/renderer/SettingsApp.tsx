import { useEffect, useState } from 'react';
import type {
  DesktopStatus,
  OfflineSnapshotSummary,
  RxDesktopBridge,
  UpdateStatus,
} from '../shared/types.ts';
import { LANGS, setLang, useLang, useT } from './i18n';

// "App settings & updates" window: version, automatic updates (check / restart and update,
// what's new), and this computer's details. Opened from Help menu, the counter, or the
// "ready" notification.

function bridge(): RxDesktopBridge {
  return (window as unknown as { rxDesktop: RxDesktopBridge }).rxDesktop;
}

const timeIST = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    : '—';

/** Release notes are markdown from GitHub; show them as simple plain lines. */
function plainNotes(md: string): string[] {
  return md
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^#+\s*/, '')
        .replace(/^\s*[-*]\s+/, '• ')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/https?:\/\/\S+/g, '')
        .trim(),
    )
    .filter((l) => l && !/^full changelog/i.test(l))
    .slice(0, 30);
}

export function SettingsApp() {
  const t = useT();
  const lang = useLang();
  const [up, setUp] = useState<UpdateStatus | null>(null);
  const [net, setNet] = useState<DesktopStatus | null>(null);
  const [summary, setSummary] = useState<OfflineSnapshotSummary | null>(null);
  const [installMsg, setInstallMsg] = useState<string | null>(null);

  useEffect(() => {
    const b = bridge();
    void b.getUpdateStatus().then(setUp);
    void b.getStatus().then(setNet);
    void b.getOfflineSnapshotSummary().then(setSummary);
    const offUp = b.onUpdateStatus(setUp);
    const offNet = b.onStatus((s) => {
      setNet(s);
      void b.getOfflineSnapshotSummary().then(setSummary);
    });
    return () => {
      offUp();
      offNet();
    };
  }, []);

  const busy = up?.state === 'checking' || up?.state === 'downloading';
  const line =
    !up || up.state === 'idle'
      ? t('upAuto')
      : up.state === 'checking'
        ? t('upChecking')
        : up.state === 'up-to-date'
          ? t('upLatest')
          : up.state === 'downloading'
            ? t('upDownloading', { v: up.latest ?? '' })
            : up.state === 'ready'
              ? t('upReady', { v: up.latest ?? '' })
              : up.state === 'dev'
                ? t('upDev')
                : t('upError');

  async function install() {
    const res = await bridge().installUpdate();
    if (!res.ok && res.reason) setInstallMsg(res.reason);
  }

  return (
    <div className="shell set-shell" lang={lang}>
      <header className="set-head">
        <div>
          <h1 className="set-title">{t('setTitle')}</h1>
          <div className="muted">
            {t('setVersion')} · {t('setVersionNo', { v: up?.current ?? '' })}
          </div>
        </div>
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
      </header>

      <section className="card set-card">
        <h2 className="set-h2">{t('upTitle')}</h2>
        <div className={`set-status set-${up?.state ?? 'idle'}`}>
          <span className="set-dot" />
          <span>{line}</span>
        </div>
        {up?.state === 'downloading' || up?.state === 'checking' ? (
          <div className="set-progress">
            <span />
          </div>
        ) : null}
        <p className="muted set-small">{t('upAuto')}</p>
        {up?.checkedAt ? (
          <p className="muted set-small">
            {t('upLastChecked', { time: timeIST(up.checkedAt) })}
          </p>
        ) : null}
        <div className="set-actions">
          {up?.state === 'ready' ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void install()}
            >
              {t('upInstall')}
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            disabled={busy || up?.state === 'dev'}
            onClick={() => void bridge().checkForUpdates()}
          >
            {t('upCheck')}
          </button>
        </div>
        {up?.state === 'ready' ? (
          <p className="muted set-small">{t('upBillsSafe')}</p>
        ) : null}
        {installMsg ? <div className="alert-danger">{installMsg}</div> : null}

        {up?.notes && up.latest ? (
          <div className="set-notes">
            <strong>{t('whatsNew', { v: up.latest })}</strong>
            {up.publishedAt ? (
              <span className="muted set-small">
                {' '}
                · {t('released', { date: timeIST(up.publishedAt) })}
              </span>
            ) : null}
            <ul>
              {plainNotes(up.notes).map((l, i) => (
                <li key={i}>{l.replace(/^• /, '')}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="card set-card">
        <h2 className="set-h2">{t('thisComputer')}</h2>
        <dl className="set-dl">
          <dt>{t('internet')}</dt>
          <dd>{net?.online ? t('online') : t('offline')}</dd>
          <dt>{t('computerNo')}</dt>
          <dd>{summary?.deviceNo ?? '—'}</dd>
          <dt>{t('dataUpdatedAt')}</dt>
          <dd>{timeIST(summary?.snapshotAt ?? null)}</dd>
          <dt>{t('billsWaiting')}</dt>
          <dd>{net?.pendingBills ?? 0}</dd>
        </dl>
      </section>
    </div>
  );
}
