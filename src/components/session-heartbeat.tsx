"use client";

import { useEffect } from "react";
import { heartbeatSession } from "@/lib/actions/sessions";
import { createClient } from "@/lib/supabase/client";

// Fallback poll. The instant path is the Realtime push below; this covers a dropped
// connection, a sleeping tab, or the Realtime table not being enabled yet.
const BEAT_MS = 20_000;

const REVOKED_URL = "/session-conflict?reason=revoked";

/**
 * Keeps this device's login slot alive and notices when it was ended elsewhere.
 * Renders nothing. Runs in hidden tabs too (the browser throttles it, which is fine):
 * a counter PC left in the background must keep its slot.
 *
 * When another device takes this one's slot (or an owner/admin signs it out), the
 * database marks this session revoked. A Realtime subscription on that one row sends
 * the old device to the "signed out elsewhere" screen immediately instead of waiting
 * for the next poll.
 */
export function SessionHeartbeat({ sessionId }: { sessionId: string | null }) {
  useEffect(() => {
    let stopped = false;
    let leaving = false;

    function leave(url: string) {
      if (stopped || leaving) return;
      leaving = true;
      window.location.assign(url);
    }

    async function beat() {
      try {
        const { status } = await heartbeatSession();
        if (stopped || status === "ok") return;
        leave(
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
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);

    // Instant path: watch only this device's own session row.
    const supabase = sessionId ? createClient() : null;
    const channel =
      supabase && sessionId
        ? supabase
            .channel(`device-session:${sessionId}`)
            .on(
              "postgres_changes",
              { event: "UPDATE", schema: "public", table: "user_sessions", filter: `id=eq.${sessionId}` },
              (payload) => {
                const row = payload.new as { revoked_at?: string | null } | undefined;
                if (row?.revoked_at) leave(REVOKED_URL);
              },
            )
            .subscribe()
        : null;

    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
  }, [sessionId]);

  return null;
}
