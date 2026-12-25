/* CiRunFilters — time, agent, repository and status of the CI Runs list (AC-55). The values are
   controlled by the view; the agent lives in the URL. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, SelectInput } from "@devdigest/ui";
import type { Agent, CiRunStatus, Repo } from "@devdigest/shared";
import type { CiRunRange } from "@/lib/hooks/ci";
import { RANGES } from "../CiRunsView/helpers";
import { s } from "./styles";

const ALL = "";
const STATUSES = ["succeeded", "no_findings", "failed"] as const satisfies readonly CiRunStatus[];
const RANGE_LABEL = { "7d": "last7Days", "30d": "last30Days", all: "allTime" } as const satisfies Record<CiRunRange, string>;

export function CiRunFilters({
  range,
  agent,
  repo,
  status,
  agents,
  repos,
  onRange,
  onAgent,
  onRepo,
  onStatus,
}: {
  range: CiRunRange;
  agent: string | null;
  repo: string | null;
  status: CiRunStatus | null;
  agents: readonly Agent[] | undefined;
  repos: readonly Repo[] | undefined;
  onRange: (v: CiRunRange) => void;
  onAgent: (v: string | null) => void;
  onRepo: (v: string | null) => void;
  onStatus: (v: CiRunStatus | null) => void;
}) {
  const t = useTranslations("ci.runs.filters");
  const ts = useTranslations("ci.runs.status");

  // An agent id from the URL stays selectable while the agent list loads or when the agent is gone.
  const agentOptions = [{ value: ALL, label: t("allAgents") }, ...(agents ?? []).map((a) => ({ value: a.id, label: a.name }))];
  if (agent && !agentOptions.some((o) => o.value === agent)) agentOptions.push({ value: agent, label: agent });
  const repoOptions = [{ value: ALL, label: t("allRepos") }, ...(repos ?? []).map((r) => ({ value: r.full_name, label: r.full_name }))];
  if (repo && !repoOptions.some((o) => o.value === repo)) repoOptions.push({ value: repo, label: repo });

  return (
    <div style={s.bar}>
      <div style={s.field}>
        <FormField label={t("time")}>
          <SelectInput
            mono={false}
            value={range}
            options={RANGES.map((r) => ({ value: r, label: t(RANGE_LABEL[r]) }))}
            onChange={(v) => onRange(v as CiRunRange)}
          />
        </FormField>
      </div>
      <div style={s.field}>
        <FormField label={t("agent")}>
          <SelectInput mono={false} value={agent ?? ALL} options={agentOptions} onChange={(v) => onAgent(v || null)} />
        </FormField>
      </div>
      <div style={s.field}>
        <FormField label={t("repo")}>
          <SelectInput mono={false} value={repo ?? ALL} options={repoOptions} onChange={(v) => onRepo(v || null)} />
        </FormField>
      </div>
      <div style={s.field}>
        <FormField label={t("status")}>
          <SelectInput
            mono={false}
            value={status ?? ALL}
            options={[{ value: ALL, label: t("allStatuses") }, ...STATUSES.map((v) => ({ value: v, label: ts(v) }))]}
            onChange={(v) => onStatus((v || null) as CiRunStatus | null)}
          />
        </FormField>
      </div>
    </div>
  );
}
