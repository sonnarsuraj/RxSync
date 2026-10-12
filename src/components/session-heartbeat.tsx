"use client";

import { useEffect } from "react";
import { heartbeatSession } from "@/lib/actions/sessions";

const BEAT_MS = 60_000;

/**
 * Keeps this device's login slot alive and notices when it was ended elsewhere.
 * Renders nothing. Runs in hidden tabs too (the browser throttles it to about once a
 * minute, which is plenty): a counter PC left in the background must keep its slot.
 */
export function SessionHeartbeat() {
  useEffect(() => {
    let stopped = false;

    async function beat() {
      try {
        const { status } = await heartbeatSession();
        if (stopped || status === "ok") return;
        window.location.assign(
          status === "conflict"
            ? "/session-conflict"
            : `/session-conflict?reason=${status === "revoked" ? "revoked" : "plan"}`,
        );
      } catch {
        // Offline or a transient server error: try again on the next beat.
      }
    }

    const id = setInterval(beat, BEAT_MS);
    // Coming back to a tab that slept (laptop lid, phone in pocket) re-checks right away.
    const onVisible = () => {
      if (document.visibilityState === "visible") void beat();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return null;
}
