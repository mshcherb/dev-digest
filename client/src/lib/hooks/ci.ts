/* hooks/ci.ts — React Query hooks for Export to CI (wizard, agent CI tab). */
"use client";

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiFetchBlob } from "../api";
import type {
  CiExport,
  CiExportInputBody,
  CiFilesRequestBody,
  CiFilesResponse,
  CiInstallation,
} from "@devdigest/shared";

export const ciKeys = {
  all: ["ci"] as const,
  installations: ["ci", "installations"] as const,
  agentInstallations: (agentId: string | null | undefined) => ["ci", "installations", "agent", agentId] as const,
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
