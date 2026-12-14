import { app } from 'electron';

// Sends crashes in the Windows app to the website's error log (/admin/errors) so problems on
// shop computers aren't silent. Best effort: needs internet and a signed-in session, at most
// 10 reports per run, never throws.

const MAX_REPORTS = 10;
let sent = 0;
let target: { ses: Electron.Session; siteUrl: string } | null = null;

export function initCrashReporting(
  ses: Electron.Session,
  siteUrl: string,
): void {
  target = { ses, siteUrl };
  process.on('uncaughtException', (err) => reportError(err, 'main'));
  process.on('unhandledRejection', (reason) => reportError(reason, 'main'));
}

export function reportError(
  err: unknown,
  where: 'main' | 'offline-counter',
  stackOverride?: string,
): void {
  if (!target || sent >= MAX_REPORTS) return;
  sent += 1;
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Unknown error';
  const stack = stackOverride ?? (err instanceof Error ? err.stack : undefined);
  const { ses, siteUrl } = target;
  void ses
    .fetch(`${siteUrl}/api/desktop/report-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message.slice(0, 2000),
        ...(stack ? { stack: stack.slice(0, 8000) } : {}),
        where,
        version: app.getVersion().slice(0, 20),
      }),
    })
    .catch(() => {});
}
