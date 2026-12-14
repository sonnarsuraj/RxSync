import { useEffect, useRef, useState } from 'react';
import type { OfflineCashier, RxDesktopBridge } from '../shared/types.ts';
import { useErrorText, useT } from './i18n';

function bridge(): RxDesktopBridge {
  return (window as unknown as { rxDesktop: RxDesktopBridge }).rxDesktop;
}

/** "Who is billing?" — pick your name, type your offline PIN. */
export function WhoIsBilling({ onUnlocked }: { onUnlocked: () => void }) {
  const t = useT();
  const errText = useErrorText();
  const [people, setPeople] = useState<OfflineCashier[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void bridge()
      .listCashiers()
      .then((list) => {
        setPeople(list);
        if (list.length === 1) setChosen(list[0].userId);
      });
  }, []);

  useEffect(() => {
    if (chosen) pinRef.current?.focus();
  }, [chosen]);

  async function unlock() {
    if (!chosen || busy) return;
    setBusy(true);
    setError(null);
    try {
      await bridge().unlockCashier(chosen, pin);
      setPin('');
      onUnlocked();
    } catch (err) {
      setPin('');
      setError(errText(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card pin-card">
      <h2 className="pin-title">{t('whoTitle')}</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        {t('whoSub')}
      </p>
      <div className="pin-people">
        {people.map((p) => (
          <button
            key={p.userId}
            type="button"
            className={`pin-person ${chosen === p.userId ? 'pin-person-on' : ''}`}
            onClick={() => {
              setChosen(p.userId);
              setError(null);
            }}
          >
            <span className="pin-avatar">
              {p.name.slice(0, 1).toUpperCase()}
            </span>
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      {chosen ? (
        <form
          className="pin-row"
          onSubmit={(e) => {
            e.preventDefault();
            void unlock();
          }}
        >
          <input
            ref={pinRef}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            className="input pin-input"
            placeholder={t('enterPin')}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || pin.length < 4}
          >
            {t('unlock')}
          </button>
        </form>
      ) : null}
      {error ? (
        <div className="alert-danger" style={{ marginTop: 10 }}>
          {error}
        </div>
      ) : null}
    </div>
  );
}

/** Set / change the signed-in person's offline PIN (needs internet). */
export function SetPinModal({
  name,
  online,
  onClose,
}: {
  name: string;
  online: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const errText = useErrorText();
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    if (pin !== again) {
      setMsg({ ok: false, text: t('pinMismatch') });
      return;
    }
    try {
      await bridge().setOfflinePin(pin);
      setMsg({ ok: true, text: t('pinSaved') });
      setPin('');
      setAgain('');
    } catch (err) {
      setMsg({
        ok: false,
        text: errText(err instanceof Error ? err.message : String(err)),
      });
    }
  }

  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong>{t('pinTitle', { name })}</strong>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            {t('close')}
          </button>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          {t('pinText')}
        </p>
        {!online ? (
          <div className="alert-danger">{t('pinNeedsInternet')}</div>
        ) : (
          <form
            style={{ display: 'grid', gap: 10 }}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              className="input"
              placeholder={t('newPin')}
              value={pin}
              onChange={(e) => setPin(digits(e.target.value))}
            />
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              className="input"
              placeholder={t('againPin')}
              value={again}
              onChange={(e) => setAgain(digits(e.target.value))}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={pin.length < 4 || again.length < 4}
            >
              {t('savePin')}
            </button>
          </form>
        )}
        {msg ? (
          <div
            className={msg.ok ? 'alert-success' : 'alert-danger'}
            style={{ marginTop: 10 }}
          >
            {msg.text}
          </div>
        ) : null}
      </div>
    </div>
  );
}
