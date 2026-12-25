"use client";

import React from "react";

/** Calls `callback` every `periodMs` while mounted; the timer is cleared on unmount (NFR-05). */
export function useAutoRefresh(callback: () => void, periodMs: number) {
  const latest = React.useRef(callback);
  React.useEffect(() => {
    latest.current = callback;
  });
  React.useEffect(() => {
    const id = setInterval(() => latest.current(), periodMs);
    return () => clearInterval(id);
  }, [periodMs]);
}
