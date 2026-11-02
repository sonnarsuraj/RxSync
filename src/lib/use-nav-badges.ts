"use client";

import { useEffect, useState } from "react";
import { getNavBadges, type NavBadges } from "@/lib/actions/nav-badges";

export const NO_BADGES: NavBadges = { lowStock: 0, outstanding: 0, openOrders: 0, chequesDue: 0, promisesDue: 0 };

// One shared fetch for everything on the page that shows these counts (sidebar and header bell): the numbers are
// reused for a minute, and a call already in flight is joined instead of repeated. Failures are ignored.
const MAX_AGE_MS = 60_000;
let cached: { at: number; value: NavBadges } | null = null;
let inflight: Promise<NavBadges> | null = null;

/** Forget the shared numbers, e.g. on sign-out, so the next person to sign in on this browser never sees them. */
export function clearNavBadgesCache() {
  cached = null;
}

function loadBadges(): Promise<NavBadges> {
  if (cached && Date.now() - cached.at < MAX_AGE_MS) return Promise.resolve(cached.value);
  if (!inflight) {
    inflight = getNavBadges()
      .then((value) => {
        cached = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Live counts for the menu and the header bell. `refreshKey` (e.g. the pathname) re-checks when the cache is a minute old. */
export function useNavBadges(refreshKey?: string): NavBadges {
  const [badges, setBadges] = useState<NavBadges>(cached?.value ?? NO_BADGES);
  useEffect(() => {
    let alive = true;
    loadBadges()
      .then((b) => {
        if (alive) setBadges(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [refreshKey]);
  return badges;
}
