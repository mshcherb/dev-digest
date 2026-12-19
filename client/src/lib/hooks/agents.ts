/* hooks/agents.ts — React Query hooks for the A2 Agents tab + Agent Editor. */
"use client";

import { skipToken, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { Agent, ModelInfo, Provider, ReviewStrategy } from "@devdigest/shared";

export const agentKeys = {
  list: ["agents"] as const,
  details: ["agent"] as const,
  detail: (id: string | null | undefined) => ["agent", id] as const,
};

/**
 * Key prefix of the eval comparisons (`evalKeys.compare` in `hooks/evals.ts` builds on it). A comparison
 * says whether each run can be promoted, which depends on the agent's current configuration, so every
 * change or removal of an agent invalidates it. It lives here because `evals.ts` imports this file.
 */
export const EVAL_COMPARE_KEY = ["agent-evals", "compare"] as const;

export function useAgents() {
  return useQuery({
    queryKey: agentKeys.list,
    queryFn: () => api.get<Agent[]>("/agents"),
  });
}

export function useAgent(id: string | null | undefined) {
  return useQuery({
    queryKey: agentKeys.detail(id),
    queryFn: () => api.get<Agent>(`/agents/${id}`),
    enabled: !!id,
  });
}

/**
 * The name of an agent that is already in the cache (its page or the list loaded it); never fetches.
 * For a label that is fine to leave out, such as a dialog subtitle.
 */
export function useCachedAgentName(id: string | null | undefined): string | null {
  const detail = useQuery<Agent>({ queryKey: agentKeys.detail(id), queryFn: skipToken });
  const list = useQuery<Agent[]>({ queryKey: agentKeys.list, queryFn: skipToken });
  return detail.data?.name ?? list.data?.find((a) => a.id === id)?.name ?? null;
}

export interface CreateAgentInput {
  name: string;
  description?: string;
  provider: Provider;
  model: string;
  system_prompt: string;
  output_schema?: unknown;
  strategy?: ReviewStrategy;
  enabled?: boolean;
}

export function useCreateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAgentInput) => api.post<Agent>("/agents", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: agentKeys.list }),
  });
}

export interface UpdateAgentInput {
  id: string;
  patch: Partial<
    Pick<
      Agent,
      | "name"
      | "description"
      | "provider"
      | "model"
      | "system_prompt"
      | "output_schema"
      | "strategy"
      | "ci_fail_on"
      | "repo_intel"
      | "enabled"
    >
  > & {
    /** Precondition, never stored: the version the caller read. Another version now → 409 `agent_version_conflict`. */
    expected_version?: number;
  };
}

export interface UpdateAgentOptions {
  /** Mutation meta. `silent: true` keeps the global error toast away when the caller shows the error itself. */
  meta?: Record<string, unknown>;
  /** Runs after the list and detail caches are updated. */
  onSuccess?: (agent: Agent) => void;
  /** Runs after a failed save, once the comparisons are marked stale (the agent may have changed under the caller). */
  onError?: (error: unknown) => void;
}

export function useUpdateAgent(options?: UpdateAgentOptions) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateAgentInput) => api.put<Agent>(`/agents/${id}`, patch),
    meta: options?.meta,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: agentKeys.list });
      qc.setQueryData(agentKeys.detail(data.id), data);
      qc.invalidateQueries({ queryKey: EVAL_COMPARE_KEY });
      options?.onSuccess?.(data);
    },
    onError: (error) => {
      // A refused or failed save may mean the agent is not what a comparison showed.
      qc.invalidateQueries({ queryKey: EVAL_COMPARE_KEY });
      options?.onError?.(error);
    },
  });
}

export function useDeleteAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/agents/${id}`),
    onSuccess: (_d, id) => {
      // Drop it from the list at once: /agents opens the first agent of this cache.
      qc.setQueryData<Agent[]>(agentKeys.list, (list) => list?.filter((a) => a.id !== id));
      qc.invalidateQueries({ queryKey: agentKeys.list });
      qc.removeQueries({ queryKey: agentKeys.detail(id) });
      qc.invalidateQueries({ queryKey: EVAL_COMPARE_KEY });
    },
  });
}

/** Dynamic model list for a provider (editor model picker). */
export function useProviderModels(provider: Provider | null | undefined) {
  return useQuery({
    queryKey: ["provider-models", provider],
    queryFn: () => api.get<ModelInfo[]>(`/providers/${provider}/models`),
    enabled: !!provider,
    staleTime: 5 * 60_000,
  });
}
