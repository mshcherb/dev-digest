"use client";

import React from "react";
import type { AgentColumn } from "@devdigest/shared";
import { elapsedMs, isLive } from "../helpers";

/**
 * Elapsed time of a queued or running column, ticked every second between two re-reads of the run
 * (AC-42). Null for a column that has ended: it shows its stored duration.
 */
export function useElapsed(column: Pick<AgentColumn, "status" | "duration_ms">, ranAt: string): number | null {
  const live = isLive(column.status);
  const [now, setNow] = React.useState(() => Date.now());
  // The moment the current `duration_ms` was received; a new value starts a new count.
  const read = React.useRef<{ base: number | null; at: number }>({ base: null, at: now });
  if (read.current.base !== column.duration_ms) read.current = { base: column.duration_ms, at: Date.now() };

  React.useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);

  return live ? elapsedMs(column, ranAt, now - read.current.at, now) : null;
}
