import { useEffect, useRef } from "react";

/**
 * Closes a dialog once a Server Action reports success.
 *
 * Takes the whole useActionState `state` object and compares it by
 * *reference*, not `state.success` by value. useActionState returns a new
 * object every time the action completes, even across repeated
 * submissions through the same long-lived dialog instance (e.g. clicking
 * "Add" twice in a row without the dialog ever unmounting) — so comparing
 * the extracted boolean would only catch the *first* success and silently
 * stop closing the dialog on every submission after that.
 *
 * This deliberately uses a useEffect rather than render-time state
 * adjustment: `close` is often a *parent* component's setState (the
 * controlled-dialog case, e.g. a row's edit dialog), and calling another
 * component's setState during this component's render throws "Cannot
 * update a component while rendering a different component." An effect is
 * the correct place for notifying something outside this component.
 */
export function useAutoClose(state: { success?: unknown }, close: () => void) {
  const prevStateRef = useRef(state);

  useEffect(() => {
    if (state !== prevStateRef.current) {
      prevStateRef.current = state;
      if (state.success) close();
    }
  }, [state, close]);
}
