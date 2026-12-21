"use client";

import { useSyncExternalStore } from "react";

const MOBILE_UA_PATTERN = /Android|iPhone|iPod|iPad/i;

function subscribe() {
  return () => {};
}

function getSnapshot() {
  if (MOBILE_UA_PATTERN.test(navigator.userAgent)) return true;
  // iPads say "Macintosh" by default (desktop-class Safari). No Mac has a touch screen, so touch points give them away.
  return /Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}

function getServerSnapshot() {
  return false;
}

/**
 * True only for phone/tablet browsers (UA sniff). Server snapshot is always false so
 * SSR/first paint matches, then flips after hydration — used to gate camera-scan UI
 * that only makes sense on a device with a rear camera, never on desktop where a
 * physical keyboard-wedge scanner is the norm.
 */
export function useIsMobileDevice() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
