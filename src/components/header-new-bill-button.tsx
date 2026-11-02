"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plus } from "lucide-react";

const BILLING = "/dashboard/billing";

/** True while the person is typing in a field or has a dialog open: shortcuts stay quiet then. */
function isTypingOrInDialog(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[role="dialog"]')) return true;
  const el = target as HTMLElement;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/**
 * The counter's main action, always one tap away: "New Bill". Ctrl+B does the same from any page (on the billing page
 * itself Ctrl+B already means "next bill", handled there). When you are already on the billing page the button steps
 * aside, so the header has one control fewer.
 */
export function HeaderNewBillButton() {
  const pathname = usePathname();
  const router = useRouter();
  const onBilling = pathname === BILLING;

  useEffect(() => {
    if (onBilling) return;
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b") return;
      if (isTypingOrInDialog(e.target)) return;
      e.preventDefault();
      router.push(BILLING);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBilling, router]);

  if (onBilling) return null;

  return (
    <Link
      href={BILLING}
      className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs transition-all hover:bg-primary/90 active:scale-95 sm:inline-flex"
      title="Start a new bill (Ctrl+B)"
    >
      <Plus className="size-3.5" aria-hidden="true" />
      <span>New Bill</span>
      <kbd className="hidden rounded bg-primary-foreground/20 px-1 py-px font-mono text-[0.625rem] leading-tight 2xl:inline-flex">Ctrl B</kbd>
    </Link>
  );
}
