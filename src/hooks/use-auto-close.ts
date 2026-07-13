import { useState } from "react";

/**
 * Closes a dialog once a Server Action's success flag flips true, without a
 * useEffect (React's "adjust state during render" pattern) — avoids the
 * cascading-render lint warning that a naive useEffect(() => ..., [success])
 * would trigger.
 */
export function useAutoClose(success: boolean | undefined, close: () => void) {
  const [prevSuccess, setPrevSuccess] = useState(success);
  if (success !== prevSuccess) {
    setPrevSuccess(success);
    if (success) close();
  }
}
