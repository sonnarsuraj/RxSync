"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";

// Binding a number input's `value` straight to the clamped cart figure fights the cashier mid-edit: clearing the
// field to retype "5" as "15" briefly computes Number("") === 0, so the DOM value snaps to "0" before the next digit
// lands. This keeps its own draft string as the source of truth for what's displayed while typing, and only re-syncs
// from the authoritative (possibly clamped, possibly externally-changed via a stepper button) value once it
// actually differs — so external changes still show up immediately, but the user's own keystrokes are never
// overwritten out from under them.
export function CartNumberInput({
  value,
  onCommit,
  ...inputProps
}: {
  value: number;
  onCommit: (next: number) => void;
} & Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onBlur">) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    // Deferred past a microtask boundary, not called synchronously in the effect body (react-hooks/set-state-in-effect).
    queueMicrotask(() => setDraft((prev) => (Number(prev) === value ? prev : String(value))));
  }, [value]);

  return (
    <Input
      {...inputProps}
      type="number"
      value={draft}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        if (raw === "") return; // let them clear it without forcing a 0 mid-edit
        const parsed = Number(raw);
        if (!Number.isNaN(parsed)) onCommit(parsed);
      }}
      onBlur={() => {
        // Leaving the box shows what the cart actually uses: an empty/invalid draft, or one the cart refused or capped
        // (a 0 rate, more than the stock), would otherwise stay on screen while the bill uses a different number.
        if (draft === "" || Number.isNaN(Number(draft)) || Number(draft) !== value) setDraft(String(value));
      }}
    />
  );
}
