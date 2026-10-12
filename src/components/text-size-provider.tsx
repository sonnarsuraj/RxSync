"use client";

import * as React from "react";
import {
  DEFAULT_TEXT_SIZE,
  TEXT_SIZE_COOKIE,
  type TextSize,
} from "@/lib/text-size";

type TextSizeContextType = {
  size: TextSize;
  setSize: (size: TextSize) => void;
};

const TextSizeContext = React.createContext<TextSizeContextType | null>(null);

/**
 * Wraps the dashboard only. The marker element below is what globals.css looks
 * for (`html:has([data-text-size-root])`), so the landing page, login and
 * admin — which never render it — keep their own fixed sizes.
 */
export function TextSizeProvider({
  initial,
  children,
}: {
  initial: TextSize;
  children: React.ReactNode;
}) {
  const [size, setSizeState] = React.useState<TextSize>(initial);

  const setSize = React.useCallback((next: TextSize) => {
    setSizeState(next);
    try {
      document.cookie = `${TEXT_SIZE_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    } catch {
      // Cookies blocked: the choice still applies until the page reloads.
    }
  }, []);

  const value = React.useMemo(() => ({ size, setSize }), [size, setSize]);

  return (
    <TextSizeContext.Provider value={value}>
      <div data-text-size-root="" data-text-size={size} className="contents">
        {children}
      </div>
    </TextSizeContext.Provider>
  );
}

/** null outside the dashboard (e.g. the admin area) — callers should render nothing. */
export function useOptionalTextSize(): TextSizeContextType | null {
  return React.useContext(TextSizeContext);
}

export function useTextSize(): TextSizeContextType {
  return (
    React.useContext(TextSizeContext) ?? {
      size: DEFAULT_TEXT_SIZE,
      setSize: () => {},
    }
  );
}
