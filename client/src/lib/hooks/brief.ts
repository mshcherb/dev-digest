/* hooks/brief.ts — React Query hooks for /pulls/:id/brief (PR Brief). */
"use client";

import React from "react";
import {
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "../api";
import type { PrBriefResponse } from "@devdigest/shared";

export const briefKeys = {
  detail: (prId: string | null) => ["pr-brief", prId] as const,
  generate: (prId: string | null) => ["generate-brief", prId] as const,
};

/**
 * The stored brief and its `stale` flag (computes nothing). Read once the PR data has
 * loaded (`prUpdatedAt > 0`) and again after every refresh of it, which is when the
 * server may have learned of a new head SHA; the previous answer stays meanwhile.
 */
export function usePrBrief(prId: string | null, prUpdatedAt: number) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: briefKeys.detail(prId),
    queryFn: () => api.get<PrBriefResponse>(`/pulls/${prId}/brief`),
    enabled: prId != null && prUpdatedAt > 0,
    staleTime: 0,
    // The brief block shows the failure with a Retry button.
    meta: { silent: true },
  });
  const seen = React.useRef({ prId, prUpdatedAt });
  React.useEffect(() => {
    const previous = seen.current;
    seen.current = { prId, prUpdatedAt };
    // The first load of the PR data enables the query, which reads by itself.
    if (previous.prId === prId && previous.prUpdatedAt > 0 && previous.prUpdatedAt !== prUpdatedAt) {
      void qc.invalidateQueries({ queryKey: briefKeys.detail(prId), exact: true });
    }
  }, [qc, prId, prUpdatedAt]);
  return query;
}

/**
 * Generate or refresh the brief. Never runs by itself: only `generate()` sends the POST,
 * and it does nothing while one is pending. Pending state and error survive a tab switch.
 */
export function useGeneratePrBrief(prId: string | null) {
  const qc = useQueryClient();
  const mutationKey = briefKeys.generate(prId);
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: () => api.post<PrBriefResponse>(`/pulls/${prId}/brief`),
    onSuccess: async (response) => {
      const queryKey = briefKeys.detail(prId);
      await qc.cancelQueries({ queryKey, exact: true });
      qc.setQueryData<PrBriefResponse>(queryKey, response);
    },
  });
  const isPending = useIsMutating({ mutationKey }) > 0;
  const error = useMutationState({
    filters: { mutationKey },
    select: (m) => m.state.error,
  }).at(-1);
  const generate = () => {
    // Read from the cache, not from render state: two calls in one tick send one request.
    if (prId == null || qc.isMutating({ mutationKey }) > 0) return;
    mutate();
  };
  return { generate, isPending, error: error ?? null };
}
