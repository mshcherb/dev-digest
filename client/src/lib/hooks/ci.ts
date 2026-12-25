/* hooks/ci.ts — React Query hooks for Export to CI (wizard, agent CI tab). */
"use client";

import React from "react";
import { skipToken, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiFetchBlob } from "../api";
import type {
  CiExport,
  CiExportInputBody,
  CiFilesRequestBody,
  CiFilesResponse,
  CiInstallation,
  CiRefreshResult,
  CiRunDetail,
  CiRunStatus,
  CiRunsPage,
} from "@devdigest/shared";

/** The time filter of the CI Runs list; `all` sends no `since`. */
export type CiRunRange = "7d" | "30d" | "all";

export interface CiRunFilters {
  range?: CiRunRange;
  /** Agent id. */
  agent?: string | null;
  /** `owner/name`. */
  repo?: string | null;
  status?: CiRunStatus | null;
}

const RANGE_DAYS: Record<Exclude<CiRunRange, "all">, number> = { "7d": 7, "30d": 30 };

export const ciKeys = {
  all: ["ci"] as const,
  installations: ["ci", "installations"] as const,
  agentInstallations: (agentId: string | null | undefined) => ["ci", "installations", "agent", agentId] as const,
  runs: ["ci", "runs"] as const,
  runsList: (filters: CiRunFilters) => ["ci", "runs", "list", filters] as const,
  run: (id: string | null | undefined) => ["ci", "runs", "detail", id] as const,
  repoInstallations: (repo: string | null | undefined) => ["ci", "installations", "repo", repo] as const,
};

/**
 * `POST /agents/:id/ci-files`: the generated files of an export. A mutation, not a query: the wizard
 * calls it for the preview, again after an option changed, and (with `workflow_override`) to validate
 * an edit. The wizard shows the error itself, so the global toast stays away.
 */
export function useCiFiles(agentId: string) {
  return useMutation({
    mutationFn: (body: CiFilesRequestBody) => api.post<CiFilesResponse>(`/agents/${agentId}/ci-files`, body),
    meta: { silent: true },
  });
}

/** `POST /agents/:id/export-ci` with `action: "open_pr"`; a new installation row refreshes the lists. */
export function useExportCi(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CiExportInputBody) =>
      api.post<CiExport>(`/agents/${agentId}/export-ci`, { ...body, action: "open_pr" }),
    meta: { silent: true },
    onSettled: () => qc.invalidateQueries({ queryKey: ciKeys.installations }),
  });
}

/** Saves a blob through a temporary anchor and releases the object URL again. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `POST /agents/:id/export-ci` with `action: "zip"`: downloads the files; no installation is recorded. */
export function useDownloadCiZip(agentId: string, fallbackName = "devdigest-ci.zip") {
  return useMutation({
    mutationFn: async (body: CiExportInputBody) => {
      const { blob, filename } = await apiFetchBlob(`/agents/${agentId}/export-ci`, {
        method: "POST",
        body: JSON.stringify({ ...body, action: "zip" }),
      });
      saveBlob(blob, filename ?? fallbackName);
    },
    meta: { silent: true },
  });
}

/** `GET /agents/:id/ci-installations`: every export of the agent (history, per-repo status). */
export function useAgentCiInstallations(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ciKeys.agentInstallations(agentId),
    queryFn: agentId ? () => api.get<CiInstallation[]>(`/agents/${agentId}/ci-installations`) : skipToken,
    meta: { silent: true },
  });
}

/** `GET /ci/installations?repo=owner/name`: installations of any agent on one repository. */
export function useRepoCiInstallations(repo: string | null | undefined) {
  return useQuery({
    queryKey: ciKeys.repoInstallations(repo),
    queryFn: repo
      ? () => api.get<CiInstallation[]>(`/ci/installations?repo=${encodeURIComponent(repo)}`)
      : skipToken,
    meta: { silent: true },
  });
}

/**
 * `GET /ci/runs`: newest first, 50 rows a page, `next_cursor` pages onward. `since` is computed when a
 * list is first shown for a range, so the key holds the range and not a moving timestamp.
 */
export function useCiRuns(filters: CiRunFilters = {}) {
  // Fixed per range, so every page of one list (AC-107) is cut at the same instant.
  const days = filters.range && filters.range !== "all" ? RANGE_DAYS[filters.range] : null;
  const since = React.useMemo(
    () => (days ? new Date(Date.now() - days * 86_400_000).toISOString() : null),
    [days],
  );
  return useInfiniteQuery({
    queryKey: ciKeys.runsList(filters),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (since) params.set("since", since);
      if (filters.agent) params.set("agent", filters.agent);
      if (filters.repo) params.set("repo", filters.repo);
      if (filters.status) params.set("status", filters.status);
      if (pageParam) params.set("cursor", pageParam);
      const qs = params.toString();
      return api.get<CiRunsPage>(`/ci/runs${qs ? `?${qs}` : ""}`);
    },
    getNextPageParam: (last) => last.next_cursor,
    meta: { silent: true },
  });
}

/** `GET /ci/runs/:id`: the run with its findings, dependencies and digest status. */
export function useCiRun(id: string | null | undefined) {
  return useQuery({
    queryKey: ciKeys.run(id),
    queryFn: id ? () => api.get<CiRunDetail>(`/ci/runs/${encodeURIComponent(id)}`) : skipToken,
    meta: { silent: true },
  });
}

/** `POST /ci/refresh`: ingests new artifacts; the lists and installation rows are read again afterwards. */
export function useRefreshCiRuns() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<CiRefreshResult>("/ci/refresh"),
    meta: { silent: true },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ciKeys.runs });
      void qc.invalidateQueries({ queryKey: ciKeys.installations });
    },
  });
}
