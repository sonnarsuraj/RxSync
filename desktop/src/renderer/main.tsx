import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { SettingsApp } from './SettingsApp';
import './styles.css';

// Crashes on this screen go to the website's error log (best effort, needs internet).
type ErrorBridge = {
  reportRendererError?: (m: string, s?: string) => Promise<void>;
};
const report = (message: string, stack?: string) => {
  const b = (window as unknown as { rxDesktop?: ErrorBridge }).rxDesktop;
  void b
    ?.reportRendererError?.(message.slice(0, 2000), stack?.slice(0, 8000))
    .catch(() => {});
};
window.addEventListener('error', (e) =>
  report(e.message || 'Error', e.error?.stack),
);
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason as { message?: string; stack?: string } | undefined;
  report(r?.message ?? String(e.reason), r?.stack);
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      {window.location.hash === '#settings' ? <SettingsApp /> : <App />}
    </StrictMode>,
  );
}
