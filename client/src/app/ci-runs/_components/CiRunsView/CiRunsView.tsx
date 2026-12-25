/* CiRunsView — the CI Runs page (AC-53 … AC-63, AC-80, AC-95, AC-98, AC-99, AC-107, NFR-05): filters (the
   agent lives in `?agent=`), refresh with a 60 s auto-refresh, per-repository notices that keep the rows,
   the table with "Load more" and the details drawer. */
"use client";

import React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { CiRunStatus } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { PageContainer } from "@/components/page-shell";
import { useAgents } from "@/lib/hooks/agents";
import { useRepos } from "@/lib/hooks/core";
import { useCiRuns, useRefreshCiRuns, type CiRunRange } from "@/lib/hooks/ci";
import { formatTime } from "@/lib/format";
import { CiRunDetails } from "../CiRunDetails";
import { CiRunFilters } from "../CiRunFilters";
import { CiRunsTable } from "../CiRunsTable";
import { useAutoRefresh } from "./hooks/useAutoRefresh";
import { AUTO_REFRESH_MS, DEFAULT_RANGE } from "./helpers";
import { s } from "./styles";

export function CiRunsView() {
  const t = useTranslations("ci.runs");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const agent = params.get("agent");

  const [range, setRange] = React.useState<CiRunRange>(DEFAULT_RANGE);
  const [repo, setRepo] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<CiRunStatus | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = React.useState<string | null>(null);

  const runs = useCiRuns({ range, agent, repo, status });
  const agents = useAgents();
  const repos = useRepos();
  const refresh = useRefreshCiRuns();

  const startRefresh = () => {
    if (refresh.isPending) return;
    refresh.mutate(undefined, { onSettled: () => setRefreshedAt(new Date().toISOString()) });
  };
  useAutoRefresh(startRefresh, AUTO_REFRESH_MS);

  const setAgent = (v: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set("agent", v);
    else next.delete("agent");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  const rows = runs.data?.pages.flatMap((p) => p.rows) ?? [];
  const errors = refresh.data?.errors ?? [];

  let body: React.ReactNode;
  if (runs.isPending) {
    body = (
      <div role="status" aria-label={t("loading")} style={s.loading}>
        <Skeleton height={40} />
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  } else if (runs.isError) {
    body = <ErrorState title={t("errorTitle")} onRetry={() => void runs.refetch()} />;
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon="Workflow"
        title={t("emptyTitle")}
        body={t("emptyBody")}
        cta={t("emptyCta")}
        onCta={() => router.push("/agents")}
      />
    );
  } else {
    body = (
      <CiRunsTable
        rows={rows}
        repos={repos.data}
        hasMore={runs.hasNextPage}
        loadingMore={runs.isFetchingNextPage}
        onLoadMore={() => void runs.fetchNextPage()}
        onOpen={setOpenId}
      />
    );
  }

  return (
    <AppShell crumb={[{ label: t("title") }]}>
      <PageContainer
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button kind="secondary" icon="RefreshCw" loading={refresh.isPending} onClick={startRefresh}>
            {refresh.isPending ? t("refreshing") : t("refresh")}
          </Button>
        }
      >
        <div style={s.stack}>
          <div style={s.toolbar}>
            <CiRunFilters
              range={range}
              agent={agent}
              repo={repo}
              status={status}
              agents={agents.data}
              repos={repos.data}
              onRange={setRange}
              onAgent={setAgent}
              onRepo={setRepo}
              onStatus={setStatus}
            />
            <span style={s.muted}>
              {refreshedAt ? t("autoRefreshAt", { time: formatTime(refreshedAt) }) : t("autoRefreshNever")}
            </span>
          </div>
          {(refresh.isError || errors.length > 0) && (
            <div role="alert" style={s.notices}>
              {refresh.isError && <div style={s.notice}>{t("refreshFailed")}</div>}
              {errors.map((e, i) => (
                <div key={`${e.repo}:${i}`} style={s.notice}>
                  {t("repoNotice", { repo: e.repo, message: e.message })}
                </div>
              ))}
            </div>
          )}
          {body}
        </div>
      </PageContainer>
      {openId && <CiRunDetails runId={openId} onClose={() => setOpenId(null)} />}
    </AppShell>
  );
}
