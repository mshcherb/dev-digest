"use client";

import React from "react";
import type { Agent, CiExport, CiInstallation } from "@devdigest/shared";
import { useActiveRepo } from "@/lib/repo-context";
import { useAgents } from "@/lib/hooks/agents";
import { useRepos } from "@/lib/hooks/core";
import { useCiFiles, useDownloadCiZip, useExportCi, useRepoCiInstallations } from "@/lib/hooks/ci";
import { VALIDATE_DEBOUNCE_MS } from "../constants";
import {
  canContinueFromTarget,
  exportBody,
  filesKey,
  initialWizardState,
  nextWorkflowVersion,
  replacedInstallations,
  ruleErrorsFrom,
  wizardReducer,
} from "../helpers";

/** State and effects of the wizard: files generation, the debounced workflow check and the install calls. */
export function useExportWizard(agent: Agent, prefill?: CiInstallation | null) {
  const [state, dispatch] = React.useReducer(wizardReducer, prefill, initialWizardState);
  const reposQuery = useRepos();
  const repos = reposQuery.data;
  const { activeRepo } = useActiveRepo();
  const agents = useAgents();

  // The picked repo, else the active one, else the first imported one (AC-14).
  const defaultRepo =
    (activeRepo && repos?.some((r) => r.id === activeRepo.id) ? activeRepo.full_name : null) ??
    repos?.[0]?.full_name ??
    null;
  const repo = state.repo ?? defaultRepo;

  const repoInstallations = useRepoCiInstallations(repo);
  const replaced = replacedInstallations(repoInstallations.data, agent.id).map((i) => ({
    id: i.id,
    agentName: agents.data?.find((a) => a.id === i.agent_id)?.name ?? i.agent_slug,
  }));
  const nextVersion = nextWorkflowVersion(repoInstallations.data);
  const providerOk = agent.provider === "openrouter";

  // --- generation: runs when the options behind the files change, never for edits alone -----------
  const key = filesKey(state, repo);
  const generate = useCiFiles(agent.id);
  const inflight = React.useRef<string | null>(null);
  const latestKey = React.useRef(key);
  latestKey.current = key;
  const generateMutate = generate.mutate;
  React.useEffect(() => {
    if (state.step < 1 || !repo || !providerOk) return;
    if (state.generated?.key === key || state.filesError?.key === key) return;
    if (inflight.current === key) return;
    inflight.current = key;
    const requestKey = key;
    generateMutate(exportBody({ ...state, edited: false, workflow: null }, repo), {
      onSuccess: (response) => {
        if (latestKey.current === requestKey) dispatch({ type: "filesLoaded", key: requestKey, response });
      },
      onError: (error) => {
        if (latestKey.current === requestKey) dispatch({ type: "filesFailed", key: requestKey, error });
      },
      onSettled: () => {
        if (inflight.current === requestKey) inflight.current = null;
      },
    });
    // `state` is read for the options only; `key` already stands for them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.step, key, repo, providerOk, state.generated?.key, state.filesError?.key, generateMutate]);

  const filesReady = state.generated?.key === key;
  const filesError = state.filesError?.key === key ? state.filesError.error : null;
  const filesLoading = !filesReady && !filesError && state.step >= 1 && !!repo;

  // --- debounced server check of an edited workflow (AC-17) ---------------------------------------
  const validate = useCiFiles(agent.id);
  const validateMutate = validate.mutate;
  React.useEffect(() => {
    if (!state.edited || state.workflow === null || !repo) return;
    const text = state.workflow;
    const body = exportBody({ ...state, workflow: text }, repo);
    const timer = setTimeout(() => {
      validateMutate(body, {
        onSuccess: () => dispatch({ type: "rulesChecked", errors: [] }),
        onError: (error) => dispatch({ type: "rulesChecked", errors: ruleErrorsFrom(error) }),
      });
    }, VALIDATE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.workflow, state.edited, repo, validateMutate]);

  const hasRuleErrors = state.edited && state.ruleErrors.length > 0;

  // --- install ---------------------------------------------------------------------------------
  const exportCi = useExportCi(agent.id);
  const downloadZip = useDownloadCiZip(agent.id, `devdigest-ci-${agent.id}.zip`);
  const [result, setResult] = React.useState<{ kind: "pr"; data: CiExport } | { kind: "zip" } | null>(null);
  const install = React.useCallback(() => {
    if (!repo) return;
    const body = exportBody(state, repo);
    if (state.installAction === "zip") {
      downloadZip.mutate(body, { onSuccess: () => setResult({ kind: "zip" }) });
    } else {
      exportCi.mutate(body, { onSuccess: (data) => setResult({ kind: "pr", data }) });
    }
  }, [repo, state, downloadZip, exportCi]);
  const installMutation = state.installAction === "zip" ? downloadZip : exportCi;

  const canContinueTarget = canContinueFromTarget({
    repo,
    providerOk,
    replaced,
    confirmReplace: state.confirmReplace,
  });

  return {
    state,
    dispatch,
    repo,
    repos,
    reposLoading: reposQuery.isLoading,
    replaced,
    nextVersion,
    providerOk,
    canContinueTarget,
    filesReady,
    filesError,
    filesLoading,
    hasRuleErrors,
    install,
    installPending: installMutation.isPending,
    installError: installMutation.isError ? installMutation.error : null,
    result,
  };
}
