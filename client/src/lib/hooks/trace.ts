/* hooks/trace.ts — A5 Run Trace. GET /runs/:id/trace returns the ENTIRE
   trace of one run as a single document (config + stats + prompt_assembly +
   tool_calls[] + raw_output + memory_pulled[] + full log). Registered by A2;
   A5 enriches the document it returns. Live events stream via useRunEvents
   (hooks/reviews.ts) — the drawer combines both. */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type { RunTrace } from "@devdigest/shared";

/** A run is `done` before its trace row is saved, so a 404 right after the end is retried. */
export const TRACE_RETRY_DELAY_MS = 1000;
export const TRACE_MAX_RETRIES = 15;

export function useRunTrace(runId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["run-trace", runId],
    queryFn: () => api.get<RunTrace>(`/runs/${runId}/trace`),
    enabled: !!runId && enabled,
    // AC-52: keep loading while the trace row is not there yet; any other error fails at once.
    retry: (count: number, err: unknown) =>
      err instanceof ApiError && err.status === 404 && count < TRACE_MAX_RETRIES,
    retryDelay: TRACE_RETRY_DELAY_MS,
  });
}
