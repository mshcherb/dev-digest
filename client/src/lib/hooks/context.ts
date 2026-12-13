/* hooks/context.ts — React Query hooks for project context (M-context): the document list of a
   repository, one document, and the ordered attachments of an agent or a skill.
   Only (repository, path) is stored on the server; text is read from the clone. */
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  AgentContext,
  AttachedDocument,
  ContextAttachmentsInput,
  ProjectDocumentDetail,
  ProjectDocumentList,
  SkillContext,
} from "../types";

export const contextKeys = {
  list: (repoId: string) => ["context", repoId] as const,
  file: (repoId: string, path: string) => ["context-file", repoId, path] as const,
  agent: (agentId: string, repoId: string) => ["agent-context", agentId, repoId] as const,
  skill: (skillId: string, repoId: string) => ["skill-context", skillId, repoId] as const,
};

export function useContextFiles(repoId: string | null | undefined) {
  return useQuery({
    queryKey: contextKeys.list(repoId ?? ""),
    queryFn: () => api.get<ProjectDocumentList>(`/repos/${repoId}/context`),
    enabled: !!repoId,
  });
}

/** Rescan the clone: the response is the new list, written to the cache (no page reload, no refetch). */
export function useReindexContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (repoId: string) =>
      api.post<ProjectDocumentList>(`/repos/${repoId}/context/reindex`),
    onSuccess: (list, repoId) => qc.setQueryData(contextKeys.list(repoId), list),
  });
}

export function useContextFile(repoId: string | null | undefined, path: string | null | undefined) {
  return useQuery({
    queryKey: contextKeys.file(repoId ?? "", path ?? ""),
    queryFn: () =>
      api.get<ProjectDocumentDetail>(
        `/repos/${repoId}/context/file?path=${encodeURIComponent(path ?? "")}`,
      ),
    enabled: !!repoId && !!path,
  });
}

export function useAgentContext(agentId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: contextKeys.agent(agentId ?? "", repoId ?? ""),
    queryFn: () =>
      api.get<AgentContext>(`/agents/${agentId}/context?repo_id=${encodeURIComponent(repoId ?? "")}`),
    enabled: !!agentId && !!repoId,
  });
}

export function useSkillContext(skillId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: contextKeys.skill(skillId ?? "", repoId ?? ""),
    queryFn: () =>
      api.get<SkillContext>(`/skills/${skillId}/context?repo_id=${encodeURIComponent(repoId ?? "")}`),
    enabled: !!skillId && !!repoId,
  });
}

/** The attached rows for `paths`: known rows keep their data, new paths get a placeholder row. */
function withPaths(current: AttachedDocument[], paths: string[]): AttachedDocument[] {
  const byPath = new Map(current.map((d) => [d.path, d]));
  return paths.map(
    (path) => byPath.get(path) ?? { path, source: null, tokens: null, missing: false },
  );
}

type Owned = { attached: AttachedDocument[] };

/**
 * PUT the full ordered list. Optimistic on the cache; requests of one owner run one at a time
 * (`scope`), and the server copy is re-read after the last one. On error the cache is invalidated
 * rather than rolled back to a snapshot: a queued mutation's snapshot already holds the earlier patch.
 */
function useSetOwnerContext<T extends Owned>(
  base: "agents" | "skills",
  ownerId: string,
  repoId: string,
  queryKey: readonly unknown[],
) {
  const qc = useQueryClient();
  const mutationKey = ["set-context", base, ownerId, repoId] as const;
  const settle = (client: QueryClient) => {
    if (client.isMutating({ mutationKey }) <= 1) void client.invalidateQueries({ queryKey });
  };
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join(":") },
    mutationFn: (paths: string[]) => {
      const body: ContextAttachmentsInput = { paths };
      return api.put<T>(`/${base}/${ownerId}/context?repo_id=${encodeURIComponent(repoId)}`, body);
    },
    onMutate: async (paths) => {
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<T>(queryKey, (cur) =>
        cur ? { ...cur, attached: withPaths(cur.attached, paths) } : cur,
      );
    },
    onSettled: () => settle(qc),
  });
}

export function useSetAgentContext(agentId: string, repoId: string) {
  return useSetOwnerContext<AgentContext>("agents", agentId, repoId, contextKeys.agent(agentId, repoId));
}

export function useSetSkillContext(skillId: string, repoId: string) {
  return useSetOwnerContext<SkillContext>("skills", skillId, repoId, contextKeys.skill(skillId, repoId));
}
