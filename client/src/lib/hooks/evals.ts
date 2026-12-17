/* hooks/evals.ts — React Query hooks for the agent eval pipeline (cases, runs, comparison, dashboard).
   Every query and mutation is `meta: { silent: true }`: the screens and dialogs show their own error.
   Case and run mutations also carry `closedMessage`: one toast if their screen closed before the failure.
   Polling: EVAL_POLL_INTERVAL (2 s) while a listed run is `running`; the end of the last one
   invalidates what the run changed, once. */
"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  AgentEvalCase,
  AgentEvalCaseCreate,
  AgentEvalCaseFromFinding,
  AgentEvalCaseList,
  AgentEvalCasePreview,
  AgentEvalCaseUpdate,
  AgentEvalComparison,
  AgentEvalDashboard,
  AgentEvalPrCases,
  AgentEvalRunDetail,
  AgentEvalRunList,
  AgentEvalRunStarted,
} from "@devdigest/shared";
import { api, ApiError } from "../api";
import { EVAL_COMPARE_KEY, useUpdateAgent } from "./agents";
import { evalClosedMessage, type EvalClosedAction } from "../eval-toast";

export const EVAL_POLL_INTERVAL_MS = 2000;

/**
 * Meta of a mutation whose error a dialog or list shows itself. If the screen is closed before the
 * request fails, one toast with our own text, naming the action, tells the user instead (see `createQueryClient`).
 */
const shownByScreen = (action: EvalClosedAction) => ({ silent: true, closedMessage: evalClosedMessage(action) }) as const;

export const evalKeys = {
  all: ["agent-evals"] as const,
  preview: (findingId: string | null) => ["agent-evals", "preview", findingId] as const,
  prCasesAll: ["agent-evals", "pr-cases"] as const,
  prCases: (prId: string | null) => ["agent-evals", "pr-cases", prId] as const,
  casesAll: ["agent-evals", "cases"] as const,
  cases: (agentId: string | null) => ["agent-evals", "cases", agentId] as const,
  case: (caseId: string | null) => ["agent-evals", "case", caseId] as const,
  runsAll: ["agent-evals", "runs"] as const,
  runs: (agentId: string | null) => ["agent-evals", "runs", agentId] as const,
  runProgress: (runId: string | null) => ["agent-evals", "run", runId, "progress"] as const,
  runDetail: (runId: string | null) => ["agent-evals", "run", runId, "detail"] as const,
  compare: (oldId: string | null, newId: string | null) => [...EVAL_COMPARE_KEY, oldId, newId] as const,
  dashboard: ["agent-evals", "dashboard"] as const,
};

/** An id from a URL or a parameter as one path segment: `../agents/x` must not climb out of its route. */
const seg = (id: string | null): string => encodeURIComponent(id ?? "");

/** A 4xx answer will not change on a retry (a deleted case, a malformed id). */
function retryUnlessClientError(count: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return count < 1;
}

// ---- Cases ----

/** Preview of the case a finding would become; saves nothing. Read while `enabled` (the dialog is open). */
export function useEvalCasePreview(findingId: string | null, enabled = true) {
  return useQuery({
    queryKey: evalKeys.preview(findingId),
    queryFn: () => api.get<AgentEvalCasePreview>(`/findings/${seg(findingId)}/eval-case`),
    enabled: findingId != null && enabled,
    staleTime: 0,
    gcTime: 0,
    retry: retryUnlessClientError,
    meta: { silent: true },
  });
}

/** Cases already made from the findings of one PR; one shared query per PR. */
export function usePrEvalCases(prId: string | null) {
  return useQuery({
    queryKey: evalKeys.prCases(prId),
    queryFn: () => api.get<AgentEvalPrCases>(`/pulls/${seg(prId)}/eval-cases`),
    enabled: prId != null,
    meta: { silent: true },
  });
}

export function useAgentEvalCases(agentId: string | null) {
  return useQuery({
    queryKey: evalKeys.cases(agentId),
    queryFn: () => api.get<AgentEvalCaseList>(`/agents/${seg(agentId)}/eval-cases`),
    enabled: agentId != null,
    meta: { silent: true },
  });
}

/** One case in full. A 404 is final (no retry): the screen shows "no longer exists". */
export function useEvalCase(caseId: string | null) {
  return useQuery({
    queryKey: evalKeys.case(caseId),
    queryFn: () => api.get<AgentEvalCase>(`/eval-cases/${seg(caseId)}`),
    enabled: caseId != null,
    retry: retryUnlessClientError,
    meta: { silent: true },
  });
}

function afterCaseChange(qc: QueryClient, saved: AgentEvalCase) {
  qc.setQueryData(evalKeys.case(saved.id), saved);
  void qc.invalidateQueries({ queryKey: evalKeys.cases(saved.agent_id) });
}

/** Turn a finding into a case. 409 `eval_case_exists` carries `details.case_id` (see `existingCaseId`). */
export function useCreateEvalCase(findingId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    meta: shownByScreen("createFromFinding"),
    mutationFn: (body: AgentEvalCaseFromFinding) =>
      api.post<AgentEvalCase>(`/findings/${seg(findingId)}/eval-case`, body),
    onSuccess: (saved) => {
      afterCaseChange(qc, saved);
      void qc.invalidateQueries({ queryKey: evalKeys.prCasesAll });
    },
    onError: (error) => {
      // The case exists already: the PR's card must learn about it too.
      if (error instanceof ApiError && error.code === "eval_case_exists") {
        void qc.invalidateQueries({ queryKey: evalKeys.prCasesAll });
      }
    },
  });
}

/** Write a case by hand (Case Editor). 201 with the saved case; 422 names a bad diff or expectation, 422 `eval_diff_too_large`. */
export function useCreateManualEvalCase(agentId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    meta: shownByScreen("createManual"),
    mutationFn: (body: AgentEvalCaseCreate) => api.post<AgentEvalCase>(`/agents/${seg(agentId)}/eval-cases`, body),
    onSuccess: (saved) => afterCaseChange(qc, saved),
  });
}

export function useUpdateEvalCase(caseId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    meta: shownByScreen("update"),
    mutationFn: (body: AgentEvalCaseUpdate) => api.patch<AgentEvalCase>(`/eval-cases/${seg(caseId)}`, body),
    onSuccess: (saved) => afterCaseChange(qc, saved),
  });
}

export function useConfirmEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    meta: shownByScreen("confirm"),
    mutationFn: (caseId: string) => api.post<AgentEvalCase>(`/eval-cases/${seg(caseId)}/confirm`),
    onSuccess: (saved) => afterCaseChange(qc, saved),
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    meta: shownByScreen("delete"),
    mutationFn: (caseId: string) => api.del<{ ok: true }>(`/eval-cases/${seg(caseId)}`),
    onSuccess: (_ok, caseId) => {
      qc.removeQueries({ queryKey: evalKeys.case(caseId), exact: true });
      void qc.invalidateQueries({ queryKey: evalKeys.casesAll });
      void qc.invalidateQueries({ queryKey: evalKeys.prCasesAll });
    },
  });
}

// ---- Runs ----

/**
 * Start a run of the whole set, or of one case (`start(caseId)`). Answers 202 `{ run_id }`; 409
 * `eval_run_in_progress` / `eval_no_confirmed_cases`, 429 (10 per minute), `config_error`.
 * Success refreshes the lists, so their polling begins at once.
 */
export function useStartEvalRun(agentId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    meta: shownByScreen("start"),
    mutationFn: (caseId?: string) =>
      api.post<AgentEvalRunStarted>(`/agents/${seg(agentId)}/eval-runs`, caseId ? { case_id: caseId } : undefined),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: evalKeys.runs(agentId) });
      void qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      void qc.invalidateQueries({ queryKey: evalKeys.dashboard });
    },
  });
}

/** Calls `onEnded` once when `running` goes from true to false; the first value only sets the baseline. */
function useOnRunningEnded(running: boolean | undefined, onEnded: () => void) {
  const previous = React.useRef<boolean | undefined>(undefined);
  const latest = React.useRef(onEnded);
  latest.current = onEnded;
  React.useEffect(() => {
    if (running === undefined) return;
    if (previous.current === true && !running) latest.current();
    previous.current = running;
  }, [running]);
}

const anyRunning = (runs: readonly { status: string }[] | undefined) =>
  runs?.some((r) => r.status === "running") ?? false;

/** Runs of an agent (newest 50, usable 30, `newer_full`). Polls while one is running, then refreshes once. */
export function useAgentEvalRuns(agentId: string | null) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: evalKeys.runs(agentId),
    queryFn: () => api.get<AgentEvalRunList>(`/agents/${seg(agentId)}/eval-runs`),
    enabled: agentId != null,
    refetchInterval: (q) => (anyRunning(q.state.data?.runs) ? EVAL_POLL_INTERVAL_MS : false),
    meta: { silent: true },
  });
  useOnRunningEnded(query.data ? anyRunning(query.data.runs) : undefined, () => {
    // This list has just read the end state itself; refetching it would repeat the request.
    void qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
    void qc.invalidateQueries({ queryKey: evalKeys.dashboard });
  });
  return query;
}

/** Latest runs of every agent. Polls while one is running; at the end of the last one refreshes the lists of the agents that ran. */
export function useEvalDashboard() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: evalKeys.dashboard,
    queryFn: () => api.get<AgentEvalDashboard>("/eval-dashboard"),
    refetchInterval: (q) => (anyRunning(q.state.data?.runs) ? EVAL_POLL_INTERVAL_MS : false),
    meta: { silent: true },
  });
  const runningAgents = React.useRef<Set<string>>(new Set());
  if (query.data) {
    for (const r of query.data.runs) if (r.status === "running") runningAgents.current.add(r.agent_id);
  }
  useOnRunningEnded(query.data ? anyRunning(query.data.runs) : undefined, () => {
    for (const agentId of runningAgents.current) {
      void qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      void qc.invalidateQueries({ queryKey: evalKeys.runs(agentId) });
    }
    runningAgents.current.clear();
  });
  return query;
}

/**
 * One run. While it is `running`: `GET ?view=progress` every 2 s (`pr`, `diff`, `snapshot` are null).
 * When it ends: the full detail is read once and the agent's cases, runs and the dashboard are
 * invalidated once. `run` is the full detail when read, else the latest progress answer; a remount
 * of a running run polls again.
 */
export function useEvalRun(runId: string | null) {
  const qc = useQueryClient();
  const progress = useQuery({
    queryKey: evalKeys.runProgress(runId),
    queryFn: () => api.get<AgentEvalRunDetail>(`/eval-runs/${seg(runId)}?view=progress`),
    enabled: runId != null,
    staleTime: 0,
    retry: retryUnlessClientError,
    refetchInterval: (q) => (q.state.data?.status === "running" ? EVAL_POLL_INTERVAL_MS : false),
    meta: { silent: true },
  });
  const status = progress.data?.status;
  const agentId = progress.data?.agent_id ?? null;
  const detail = useQuery({
    queryKey: evalKeys.runDetail(runId),
    queryFn: () => api.get<AgentEvalRunDetail>(`/eval-runs/${seg(runId)}`),
    enabled: runId != null && status != null && status !== "running",
    retry: retryUnlessClientError,
    meta: { silent: true },
  });
  useOnRunningEnded(status === undefined ? undefined : status === "running", () => {
    void qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
    void qc.invalidateQueries({ queryKey: evalKeys.runs(agentId) });
    void qc.invalidateQueries({ queryKey: evalKeys.dashboard });
  });
  const error = progress.error ?? detail.error;
  return {
    run: detail.data ?? progress.data,
    isFull: detail.data !== undefined,
    isLoading: progress.isPending || (status !== "running" && detail.isPending && !detail.isError),
    error,
    refetch: () => {
      void (progress.isError ? progress.refetch() : detail.refetch());
    },
  };
}

/**
 * Two usable runs of one agent; the server orders them by start time. Its `promote` part depends on
 * the agent's current configuration, which changes outside this query, so it is never trusted from the
 * cache: it is read again on every open (`staleTime: 0`, `refetchOnMount: "always"`), and the screen
 * offers no Promote while `isFetching`.
 */
export function useEvalComparison(oldId: string | null, newId: string | null) {
  return useQuery({
    staleTime: 0,
    refetchOnMount: "always",
    queryKey: evalKeys.compare(oldId, newId),
    queryFn: () =>
      api.get<AgentEvalComparison>(
        `/eval-runs/compare?old=${encodeURIComponent(oldId ?? "")}&new=${encodeURIComponent(newId ?? "")}`,
      ),
    enabled: oldId != null && newId != null,
    retry: retryUnlessClientError,
    meta: { silent: true },
  });
}

/** One finished run in full, read for Promote: its provider, model, strategy and snapshot prompt. */
export function useEvalRunDetail(runId: string | null) {
  return useQuery({
    queryKey: evalKeys.runDetail(runId),
    queryFn: () => api.get<AgentEvalRunDetail>(`/eval-runs/${seg(runId)}`),
    enabled: runId != null,
    retry: retryUnlessClientError,
    meta: { silent: true },
  });
}

/**
 * Save a run's four values as the agent's next version: `PUT /agents/:id` through `useUpdateAgent`.
 * The error is shown by the confirmation (`silent`), or by one toast if it was closed first. After a
 * save everything that shows the agent's current configuration is stale: all eval queries (the
 * comparison's `promote`, runs, dashboard) and, through `useUpdateAgent`, the agent and its list.
 */
export function usePromoteEvalRun() {
  const qc = useQueryClient();
  return useUpdateAgent({
    meta: shownByScreen("promote"),
    onSuccess: () => {
      // The comparisons are already invalidated by `useUpdateAgent`; a second pass would restart their read.
      void qc.invalidateQueries({ queryKey: evalKeys.all, predicate: (q) => q.queryKey[1] !== EVAL_COMPARE_KEY[1] });
    },
  });
}
