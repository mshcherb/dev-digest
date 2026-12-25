/* CiTab — where an agent runs in CI: deployments per repo, the fail-on gate, the export history,
   and the entry to the Export to CI wizard. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, FormField, SelectInput, Skeleton } from "@devdigest/ui";
import type { Agent, CiFailOn, CiInstallation } from "@devdigest/shared";
import { useUpdateAgent } from "@/lib/hooks/agents";
import { useAgentCiInstallations } from "@/lib/hooks/ci";
import { formatDateTime } from "@/lib/format";
import { ExportWizard } from "../ExportWizard";
import { activeRepoCount, failOnDrift, isWebUrl, latestPerRepo, newestFirst } from "./helpers";
import { s } from "./styles";

const FAIL_ON_VALUES = ["critical", "warning", "any", "never"] as const satisfies readonly CiFailOn[];

export function CiTab({ agent }: { agent: Agent }) {
  const t = useTranslations("ci.ciTab");
  const query = useAgentCiInstallations(agent.id);
  const update = useUpdateAgent();
  // `undefined`: closed. `null`: open without a prefill ("Add to CI"). An installation: "Update CI config".
  const [wizard, setWizard] = React.useState<CiInstallation | null | undefined>(undefined);

  const installations = query.data ?? [];
  const failOnOptions = FAIL_ON_VALUES.map((v) => ({ value: v, label: t(`failOn.options.${v}`) }));

  let body: React.ReactNode;
  if (query.isPending) {
    body = (
      <div role="status" aria-label={t("loading")} style={s.loading}>
        <Skeleton height={44} />
        <Skeleton height={44} />
      </div>
    );
  } else if (query.isError) {
    body = <ErrorState title={t("errorTitle")} onRetry={() => void query.refetch()} />;
  } else if (installations.length === 0) {
    body = (
      <EmptyState
        icon="GitBranch"
        title={t("emptyTitle")}
        body={t("emptyBody")}
        cta={t("addToCi")}
        onCta={() => setWizard(null)}
      />
    );
  } else {
    const rows = latestPerRepo(installations);
    body = (
      <>
        <section style={s.section}>
          <div style={s.head}>
            <h2 style={s.h2}>{t("deployment")}</h2>
            <Badge color="var(--ok)">{t("activeIn", { count: activeRepoCount(installations) })}</Badge>
            <div style={s.spacer} />
            <Button kind="primary" icon="Plus" onClick={() => setWizard(null)}>
              {t("addToCi")}
            </Button>
          </div>
          <ul style={s.list}>
            {rows.map((i) => {
              const drift = failOnDrift(i, agent.ci_fail_on);
              return (
                <li key={i.id} style={s.row}>
                  <span style={s.repo}>{i.repo}</span>
                  <Badge>{t("gha")}</Badge>
                  <span>{t(`status.${i.status}`)}</span>
                  <span className="mono" style={s.muted}>
                    v{i.workflow_version}
                  </span>
                  <span style={s.muted}>{formatDateTime(i.installed_at)}</span>
                  {isWebUrl(i.pr_url) && (
                    <a href={i.pr_url} target="_blank" rel="noopener noreferrer" style={s.link}>
                      {t("prLink", { number: i.pr_number ?? 0 })}
                    </a>
                  )}
                  <div style={s.spacer} />
                  <Button kind="secondary" size="sm" onClick={() => setWizard(i)}>
                    {t("updateConfig")}
                  </Button>
                  {drift && (
                    <div style={s.drift}>
                      {t("drift", { repo: i.repo, value: t(`failOn.options.${drift}`) })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <section style={s.section}>
          <h2 style={s.h2}>{t("history")}</h2>
          <ul style={s.list}>
            {newestFirst(installations).map((i) => (
              <li key={i.id} style={s.row}>
                <span style={s.repo}>{i.repo}</span>
                <span className="mono" style={s.muted}>
                  v{i.workflow_version}
                </span>
                <span>{t(`status.${i.status}`)}</span>
                <span style={s.muted}>{formatDateTime(i.installed_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </>
    );
  }

  return (
    <div style={s.wrap}>
      {body}
      <div style={s.failOn}>
        <FormField label={t("failOn.label")} hint={t("failOn.hint")}>
          <SelectInput
            value={agent.ci_fail_on}
            options={failOnOptions}
            mono={false}
            onChange={(v) => update.mutate({ id: agent.id, patch: { ci_fail_on: v as CiFailOn } })}
          />
        </FormField>
      </div>
      {/* Rendered beside every branch above: a refetch that flips the branch must not close it. */}
      {wizard !== undefined && <ExportWizard agent={agent} prefill={wizard} onClose={() => setWizard(undefined)} />}
    </div>
  );
}
