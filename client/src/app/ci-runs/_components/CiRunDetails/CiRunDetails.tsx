/* CiRunDetails — the details of one CI run in a drawer (AC-59, AC-94, AC-62): short commit SHA with a copy
   of the full value, attempt, manifest version, model, runner version, dependencies, digest status, the
   error of a failed run and the stored findings, or a pointer to GitHub when none are stored. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Drawer, ErrorState, Skeleton } from "@devdigest/ui";
import type { Severity } from "@devdigest/shared";
import { useCiRun } from "@/lib/hooks/ci";
import { isWebUrl } from "@/lib/web-url";
import { dependencyEntries, findingLocation, shortSha } from "../CiRunsView/helpers";
import { s } from "./styles";

const SEVERITY_COLOR = { CRITICAL: "var(--crit)", WARNING: "var(--warn)", SUGGESTION: "var(--text-secondary)" } as const satisfies Record<Severity, string>;

export function CiRunDetails({ runId, onClose }: { runId: string; onClose: () => void }) {
  const t = useTranslations("ci.runs.details");
  const query = useCiRun(runId);
  const [copied, setCopied] = React.useState(false);
  const run = query.data;

  const copySha = () => {
    if (!run) return;
    void navigator.clipboard?.writeText(run.commit_sha).then(() => setCopied(true));
  };

  let body: React.ReactNode;
  if (query.isPending) {
    body = (
      <div role="status" aria-label={t("loading")} style={s.body}>
        <Skeleton height={20} />
        <Skeleton height={20} />
        <Skeleton height={20} />
      </div>
    );
  } else if (query.isError) {
    body = <ErrorState title={t("errorTitle")} onRetry={() => void query.refetch()} />;
  } else {
    const deps = dependencyEntries(run!.dependencies);
    const d = run!;
    body = (
      <div style={s.body}>
        <dl style={s.grid}>
          <dt style={s.dt}>{t("commit")}</dt>
          <dd style={s.dd}>
            <span style={s.inline}>
              <span className="mono" title={d.commit_sha}>
                {shortSha(d.commit_sha)}
              </span>
              <Button kind="ghost" size="sm" icon="Copy" onClick={copySha}>
                {copied ? t("copied") : t("copySha")}
              </Button>
            </span>
          </dd>
          <dt style={s.dt}>{t("attempt")}</dt>
          <dd style={s.dd}>{d.actions_run_attempt}</dd>
          <dt style={s.dt}>{t("manifest")}</dt>
          <dd style={s.dd}>{d.agent_version == null ? t("none") : `v${d.agent_version}`}</dd>
          <dt style={s.dt}>{t("model")}</dt>
          <dd style={s.dd}>{d.model}</dd>
          <dt style={s.dt}>{t("runner")}</dt>
          <dd style={s.dd}>{d.runner_version}</dd>
          <dt style={s.dt}>{t("digest")}</dt>
          <dd style={s.dd}>{d.digest_status === "matched" ? t("digestMatched") : t("digestUnavailable")}</dd>
          <dt style={s.dt}>{t("dependencies")}</dt>
          <dd style={s.dd}>
            {deps.length === 0 ? (
              t("noDependencies")
            ) : (
              <ul style={s.list}>
                {deps.map(([name, version]) => (
                  <li key={name} className="mono">
                    {name} {version}
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </dl>
        {d.error && (
          <section style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h3 style={s.h3}>{t("error")}</h3>
            <div style={s.error}>{d.error}</div>
          </section>
        )}
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h3 style={s.h3}>{t("findings")}</h3>
          {d.findings.length === 0 ? (
            <div style={s.inline}>
              <span>{t("findingsOnGitHub")}</span>
              {isWebUrl(d.job_url) && (
                <a href={d.job_url} target="_blank" rel="noopener noreferrer" style={s.link}>
                  {t("openJob")}
                </a>
              )}
            </div>
          ) : (
            <ul style={s.list}>
              {d.findings.map((f) => (
                <li key={f.id} style={s.finding}>
                  <span style={s.inline}>
                    <Badge color={SEVERITY_COLOR[f.severity]}>{t(`severity.${f.severity}`)}</Badge>
                    <strong>{f.title}</strong>
                  </span>
                  <span className="mono" style={s.location}>
                    {findingLocation(f)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <Drawer title={t("title")} subtitle={run ? `${run.repo} · ${run.agent_name}` : undefined} onClose={onClose}>
      {body}
    </Drawer>
  );
}
