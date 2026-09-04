"use client";

import { useSyncExternalStore } from "react";

const MOBILE_UA_PATTERN = /Android|iPhone|iPod|iPad/i;

function subscribe() {
  return () => {};
}

function getSnapshot() {
  return MOBILE_UA_PATTERN.test(navigator.userAgent);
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
