"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { DocumentPreview } from "@/components/project-document";
import { useContextFile, useContextFiles, useReindexContext } from "@/lib/hooks/context";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import type { ProjectDocument } from "@/lib/types";
import { buildTree, errorKey } from "./helpers";
import { DocumentTree } from "./_components/DocumentTree";
import { SKELETON_ROWS } from "./constants";
import { s } from "./styles";

export function ProjectContextView({ repoId }: { repoId: string }) {
  const t = useTranslations("context");
  const { repos } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const list = useContextFiles(repoId);
  const reindex = useReindexContext();
  const [selectedPath, setSelectedPath] = React.useState<string | null>(null);

  const data = list.data;
  const byPath = React.useMemo(
    () => new Map<string, ProjectDocument>((data?.documents ?? []).map((d) => [d.path, d])),
    [data],
  );
  const tree = React.useMemo(() => buildTree([...byPath.keys()]), [byPath]);
  const selected = selectedPath && byPath.has(selectedPath) ? selectedPath : null;
  const file = useContextFile(repoId, selected);

  const repo = repos.find((r) => r.id === repoId);
  const crumb = [{ label: t("page.crumbWorkspace") }, { label: t("page.crumbContext") }];
  const rescan = () => reindex.mutate(repoId);
  const scanning = reindex.isPending;

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  // The error state wins over any cached list: a failed refetch or rescan must not leave a stale list.
  const error = reindex.isError ? reindex.error : list.isError ? list.error : null;

  let body: React.ReactNode;
  if (error) {
    const key = errorKey(error);
    body = (
      <ErrorState
        title={t("errors.title")}
        body={t(`errors.${key}`, { message: error.message })}
        onRetry={rescan}
      />
    );
  } else if (list.isLoading || !data) {
    body = (
      <div style={s.skeletons} aria-busy="true">
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <Skeleton key={i} height={28} />
        ))}
      </div>
    );
  } else if (data.documents.length === 0) {
    body = (
      <EmptyState
        icon="FileText"
        title={t("page.empty.title")}
        body={t("page.empty.body")}
        cta={scanning ? t("page.rescanning") : t("page.empty.cta")}
        onCta={rescan}
        ctaLoading={scanning}
      />
    );
  } else {
    body = (
      <div style={s.split}>
        <div style={{ ...s.pane, ...s.treePane }}>
          <div style={s.treeScroll}>
            <DocumentTree nodes={tree} documents={byPath} selected={selected} onSelect={setSelectedPath} />
          </div>
          <div style={s.footer}>
            <span>
              {t("page.footer", { count: data.documents.length, tokens: data.tokens_total })}
            </span>
            {data.total_found > data.documents.length && (
              <span role="status">
                {t("page.capNotice", { shown: data.documents.length, total: data.total_found })}
              </span>
            )}
          </div>
        </div>
        {/* Keyed by the selection so a new document starts at the top of the pane. */}
        <div key={selected ?? ""} data-testid="preview-pane" style={{ ...s.pane, ...s.preview }}>
          {selected ? (
            <DocumentPreview document={file.data} isLoading={file.isLoading} isError={file.isError} />
          ) : (
            <p style={s.note}>{t("page.selectPrompt")}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.container}>
        <div style={s.header}>
          <div style={s.titles}>
            <h1 style={s.h1}>{t("page.title")}</h1>
            <p style={s.subtitle}>
              {t("page.subtitle", { repo: repo?.full_name ?? t("page.repoFallback") })}
            </p>
          </div>
          {data && !error && data.documents.length > 0 && (
            <div style={s.actions}>
              <Button kind="secondary" icon="RefreshCw" loading={scanning} onClick={rescan}>
                {scanning ? t("page.rescanning") : t("page.rescan")}
              </Button>
            </div>
          )}
        </div>
        {body}
      </div>
    </AppShell>
  );
}
