/* hooks/multi-agent.ts — Multi-Agent Review reads: one run (re-read every 2 s while it runs),
   the latest run pointer, and the per-agent run estimates. There is no per-column SSE stream:
   a browser allows 6 per origin, so the page re-reads instead (NFR-09). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type { AgentRunEstimate, MultiAgentRun, MultiAgentRunLatest } from "@devdigest/shared";

/** How often a running multi-agent run is read again (NFR-05: a change shows within 3 s). */
export const MULTI_AGENT_POLL_MS = 2000;

export const multiAgentKeys = {
  all: ["multi-agent"] as const,
  run: (id: string | null | undefined) => ["multi-agent", "run", id] as const,
  latest: ["multi-agent", "latest"] as const,
  estimates: ["multi-agent", "estimates"] as const,
};

/**
 * One multi-agent run. Re-read every 2 s while its status is `running`; once it is settled the
 * polling stops. When a re-read fails, TanStack keeps the previous data (AC-66, AC-55).
 */
export function useMultiAgentRun(id: string | null | undefined) {
  return useQuery({
    queryKey: multiAgentKeys.run(id),
    queryFn: () => api.get<MultiAgentRun>(`/multi-agent-runs/${id}`),
    enabled: !!id,
    refetchInterval: (query) =>
      query.state.data?.status === "running" ? MULTI_AGENT_POLL_MS : false,
    // An unknown id (404/422) will not appear by waiting; anything else gets two more tries.
    retry: (count, err) =>
      !(err instanceof ApiError && (err.status === 404 || err.status === 422)) && count < 2,
  });
}

/** Pointer to the newest multi-agent run of the workspace, or null. */
export function useLatestMultiAgentRun() {
  return useQuery({
    queryKey: multiAgentKeys.latest,
    queryFn: () => api.get<MultiAgentRunLatest>("/multi-agent-runs/latest"),
  });
}

/** Estimates from each agent's last 10 done local runs; agents without runs have no entry. */
export function useRunEstimates() {
  return useQuery({
    queryKey: multiAgentKeys.estimates,
    queryFn: () => api.get<AgentRunEstimate[]>("/run-estimates"),
    // The caller keeps working without estimates (AC-58), so a failure is not retried at length.
    retry: 1,
  });
}
