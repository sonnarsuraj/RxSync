import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  isAllowedAppOrigin,
  isAllowedChildWindowUrl,
  isAllowedExternalUrl,
  isAllowedIpcOrigin,
  isAllowedPermission,
  parseDesktopAuthDeepLink,
  resolveSafeRendererPath,
} from '../src/shared/security.ts';

const SITE_ORIGIN = 'https://rxsync.vercel.app';

describe('desktop security helpers', () => {
  it('allows only exact site origin and app://rxsync origin', () => {
    assert.equal(
      isAllowedAppOrigin('https://rxsync.vercel.app/dashboard', SITE_ORIGIN),
      true,
    );
    assert.equal(
      isAllowedAppOrigin('app://rxsync/index.html', SITE_ORIGIN),
      true,
    );
    assert.equal(
      isAllowedAppOrigin('https://rxsync.vercel.app.evil.com', SITE_ORIGIN),
      false,
    );
    assert.equal(
      isAllowedAppOrigin('http://rxsync.vercel.app/login', SITE_ORIGIN),
      false,
    );
    assert.equal(
      isAllowedAppOrigin('file:///C:/Windows/System32/calc.exe', SITE_ORIGIN),
      false,
    );
  });

  it('validates IPC sender origins strictly', () => {
    assert.equal(isAllowedIpcOrigin(SITE_ORIGIN, SITE_ORIGIN), true);
    assert.equal(isAllowedIpcOrigin('app://rxsync', SITE_ORIGIN), true);
    assert.equal(
      isAllowedIpcOrigin('https://evil.example', SITE_ORIGIN),
      false,
    );
    assert.equal(isAllowedIpcOrigin(null, SITE_ORIGIN), false);
  });

  it('allows only safe external schemes', () => {
    assert.equal(isAllowedExternalUrl('https://wa.me/919999999999'), true);
    assert.equal(isAllowedExternalUrl('mailto:support.rxsync@gmail.com'), true);
    assert.equal(isAllowedExternalUrl('tel:+919999999999'), true);
    assert.equal(isAllowedExternalUrl('upi://pay?pa=test@upi'), true);
    assert.equal(isAllowedExternalUrl('javascript:alert(1)'), false);
    assert.equal(isAllowedExternalUrl('file:///C:/secret.txt'), false);
  });

  it('grants only allowlisted permissions to our own site origin', () => {
    assert.equal(
      isAllowedPermission(
        'media',
        `${SITE_ORIGIN}/dashboard/billing`,
        SITE_ORIGIN,
      ),
      true,
    );
    assert.equal(
      isAllowedPermission('notifications', SITE_ORIGIN, SITE_ORIGIN),
      true,
    );
    assert.equal(
      isAllowedPermission(
        'clipboard-sanitized-write',
        SITE_ORIGIN,
        SITE_ORIGIN,
      ),
      true,
    );
    assert.equal(
      isAllowedPermission('geolocation', SITE_ORIGIN, SITE_ORIGIN),
      false,
    );
    assert.equal(
      isAllowedPermission('media', 'https://evil.example', SITE_ORIGIN),
      false,
    );
  });

  it('allows only same-origin printable child windows and about:blank', () => {
    assert.equal(isAllowedChildWindowUrl('about:blank', SITE_ORIGIN), true);
    assert.equal(
      isAllowedChildWindowUrl(
        `${SITE_ORIGIN}/dashboard/sales/123/invoice`,
        SITE_ORIGIN,
      ),
      true,
    );
    assert.equal(
      isAllowedChildWindowUrl(
        `${SITE_ORIGIN}/dashboard/sales/123/invoice/receipt`,
        SITE_ORIGIN,
      ),
      true,
    );
    assert.equal(
      isAllowedChildWindowUrl(
        `${SITE_ORIGIN}/dashboard/customers/c1/receipt/t1`,
        SITE_ORIGIN,
      ),
      true,
    );
    assert.equal(
      isAllowedChildWindowUrl(`${SITE_ORIGIN}/dashboard/billing`, SITE_ORIGIN),
      false,
    );
    assert.equal(
      isAllowedChildWindowUrl('https://evil.example/invoice', SITE_ORIGIN),
      false,
    );
  });

  it('blocks path traversal in app:// renderer requests', () => {
    const root = path.resolve('C:/app/renderer/main_window');
    assert.equal(
      resolveSafeRendererPath('app://rxsync/', root),
      path.join(root, 'index.html'),
    );
    assert.equal(
      resolveSafeRendererPath('app://rxsync/assets/app.js', root),
      path.join(root, 'assets', 'app.js'),
    );
    assert.equal(
      resolveSafeRendererPath('app://rxsync/..%5cpackage.json', root),
      null,
    );
    assert.equal(resolveSafeRendererPath('app://other/index.html', root), null);
  });

  it('validates rxsync://auth deep links strictly', () => {
    const code = 'a'.repeat(64);
    const state = 'valid_state_token_1234';
    assert.deepEqual(
      parseDesktopAuthDeepLink(`rxsync://auth?code=${code}&state=${state}`),
      { code, state },
    );
    assert.equal(
      parseDesktopAuthDeepLink(
        `https://rxsync.vercel.app/auth?code=${code}&state=${state}`,
      ),
      null,
    );
    assert.equal(
      parseDesktopAuthDeepLink(`rxsync://other?code=${code}&state=${state}`),
      null,
    );
    assert.equal(
      parseDesktopAuthDeepLink(`rxsync://auth?code=short&state=${state}`),
      null,
    );
  });
});
