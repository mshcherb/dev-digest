/* CiRunsTable — the CI runs list (AC-53, AC-54, AC-60, AC-61, AC-63, AC-80, AC-107). Trace opens the shared
   run trace drawer (read-only, no live mode for CI runs); Details opens the AC-59 details via `onOpen`. Every value from GitHub or
   the artifact is rendered as React text (AC-62); the job link opens only for an http(s) URL. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import type { CiRun, Repo } from "@devdigest/shared";
import { RunTraceDrawer, drawerStatus } from "@/components/run-trace-drawer";
import { formatDateTime, formatUsd } from "@/lib/format";
import { isWebUrl } from "@/lib/web-url";
import { formatDuration, prLink, severityCounts } from "../CiRunsView/helpers";
import { s } from "./styles";

const COLUMNS = ["timestamp", "repository", "pullRequest", "agent", "source", "verdict", "duration", "findings", "cost", "status", "job"] as const;

const STATUS_COLOR: Record<CiRun["status"], string> = {
  succeeded: "var(--ok)",
  no_findings: "var(--text-secondary)",
  failed: "var(--crit)",
};

export function CiRunsTable({
  rows,
  repos,
  hasMore,
  loadingMore,
  onLoadMore,
  onOpen,
}: {
  rows: readonly CiRun[];
  repos: readonly Repo[] | undefined;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("ci.runs");
  const dash = t("noPr");
  const [traceRun, setTraceRun] = React.useState<CiRun | null>(null);

  return (
    <div style={s.card}>
      <table style={s.table} aria-label={t("tableLabel")}>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c} style={s.th} scope="col">
                {t(`table.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((run) => {
            const link = prLink(run, repos);
            const counts = severityCounts(run);
            const duration = formatDuration(run.duration_ms);
            return (
              <tr key={run.id}>
                <td style={s.td}>{formatDateTime(run.ran_at)}</td>
                <td style={{ ...s.td, ...s.wrapText }}>{run.repo}</td>
                <td style={{ ...s.td, ...s.wrapText }}>
                  {run.pr_number == null ? (
                    <span style={s.muted}>{dash}</span>
                  ) : (
                    <>
                      {link &&
                        (link.external ? (
                          <a href={link.href} target="_blank" rel="noopener noreferrer" style={s.link}>
                            #{run.pr_number}
                          </a>
                        ) : (
                          <Link href={link.href} style={s.link}>
                            #{run.pr_number}
                          </Link>
                        ))}
                      {run.pr_title && <span> {run.pr_title}</span>}
                    </>
                  )}
                </td>
                <td style={{ ...s.td, ...s.wrapText }}>{run.agent_name}</td>
                <td style={s.td}>{t("source")}</td>
                <td style={s.td}>{run.verdict ? t(`verdict.${run.verdict}`) : <span style={s.muted}>{dash}</span>}</td>
                <td style={s.td}>{duration ?? <span style={s.muted}>{dash}</span>}</td>
                <td style={s.td}>
                  {counts ? (
                    <div style={s.counts}>
                      {counts.map((c) => (
                        <span key={c.key}>{t(`findingsCount.${c.key}`, { count: c.count })}</span>
                      ))}
                    </div>
                  ) : (
                    <span style={s.muted}>{dash}</span>
                  )}
                </td>
                <td style={s.td}>{formatUsd(run.cost_usd)}</td>
                <td style={s.td}>
                  <Badge color={STATUS_COLOR[run.status]}>{t(`status.${run.status}`)}</Badge>
                </td>
                <td style={s.td}>
                  <div style={s.actions}>
                    <Button kind="ghost" size="sm" onClick={() => setTraceRun(run)}>
                      {t("trace")}
                    </Button>
                    <Button kind="ghost" size="sm" onClick={() => onOpen(run.id)}>
                      {t("detailsAction")}
                    </Button>
                    {isWebUrl(run.job_url) && (
                      <a href={run.job_url} target="_blank" rel="noopener noreferrer" style={s.link}>
                        {t("job")}
                      </a>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hasMore && (
        <div style={s.more}>
          <Button kind="secondary" loading={loadingMore} onClick={onLoadMore}>
            {loadingMore ? t("loadingMore") : t("loadMore")}
          </Button>
        </div>
      )}
      {traceRun && (
        <RunTraceDrawer
          runId={traceRun.id}
          agentName={traceRun.agent_name}
          prNumber={traceRun.pr_number}
          status={drawerStatus(traceRun.status)}
          onClose={() => setTraceRun(null)}
        />
      )}
    </div>
  );
}
