import { toast } from "sonner";

/**
 * Next.js Server Actions are content-hashed per build — after any deploy, a
 * tab that was already open still references the *previous* build's action
 * IDs, which no longer exist on the newly-deployed server. Any Server Action
 * call from that tab then fails with "Server Action ... was not found on the
 * server," a message that reads like the feature itself is broken rather
 * than "this tab is just out of date." Detected here so callers can show a
 * clear "please refresh" message instead of the raw technical error.
 */
export function isStaleDeployError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("Failed to find Server Action") || message.includes("was not found on the server");
}

/** Toast with a one-click reload, for a caught error that might be either a
 * stale-deploy mismatch or a genuine failure — reload is the right recovery
 * for the former and harmless to offer for the latter. */
export function showErrorToast(error: unknown, fallbackMessage: string) {
  if (isStaleDeployError(error)) {
    toast.error("This page was open before the app was last updated.", {
      description: "Please refresh the page and try again.",
      action: { label: "Refresh", onClick: () => window.location.reload() },
      duration: 10000,
    });
    return;
  }
  toast.error(error instanceof Error ? error.message : fallbackMessage);
}
