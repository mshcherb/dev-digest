"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type {
  AttachedDocument,
  InheritedDocument,
  ProjectDocumentList,
} from "@/lib/types";
import { moveTo, setLinked, stepBy } from "@/lib/ordered-ids";
import { AttachmentRow } from "./_components/AttachmentRow";
import { NoRepositoryState } from "./_components/NoRepositoryState";
import { PreviewDrawer } from "./_components/PreviewDrawer";
import {
  attachedCount,
  buildRows,
  effectiveTokens,
  filterRows,
  knownTokens,
  listErrorKey,
  overSoftCap,
} from "./helpers";
import { s } from "./styles";

/** The part of a TanStack query this panel reads. */
interface QueryState<T> {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

/** What an agent or a skill context holds, as far as this panel is concerned. */
export interface OwnerContext {
  attached: AttachedDocument[];
  inherited?: InheritedDocument[];
}

/**
 * Context tab body shared by agents and skills: the repository's documents with the owner's own
 * attachments first (saved order = injection order), a filter, a token total with the soft cap,
 * a read-only preview drawer, and, for agents, the documents inherited from linked skills.
 * Only the ordered list of paths leaves through `onChange`.
 */
export function ContextAttachments({
  repoId,
  list,
  context,
  onChange,
  title,
  hint,
  afterAttached,
}: {
  repoId: string | null;
  list: QueryState<ProjectDocumentList>;
  context: QueryState<OwnerContext>;
  /** Full ordered list of the owner's own attached paths. */
  onChange: (paths: string[]) => void;
  /** Heading text; defaults to the agent wording. */
  title?: string;
  /** Sentence shown directly under the heading row. */
  hint?: React.ReactNode;
  /** Block rendered between the attached rows and the other rows (skill: "Serializes as"). */
  afterAttached?: React.ReactNode;
}) {
  const t = useTranslations("context");
  const [filter, setFilter] = React.useState("");
  const [dragPath, setDragPath] = React.useState<string | null>(null);
  const [previewPath, setPreviewPath] = React.useState<string | null>(null);
  const [announcement, setAnnouncement] = React.useState("");

  if (!repoId) return <NoRepositoryState />;
  if (list.isError || context.isError) {
    const key = listErrorKey(list.error ?? context.error);
    const message = (list.error ?? context.error) as { message?: string } | null;
    return (
      <ErrorState
        body={key === "generic" ? t("errors.generic", { message: message?.message ?? "" }) : t(`errors.${key}`)}
        onRetry={() => {
          void list.refetch();
          void context.refetch();
        }}
      />
    );
  }
  if (!list.data || !context.data) {
    return (
      <div style={s.loading} aria-busy="true">
        <Skeleton height={36} />
        <Skeleton height={36} />
        <Skeleton height={36} />
      </div>
    );
  }

  const documents = list.data.documents;
  const attached = context.data.attached;
  const inherited = context.data.inherited ?? [];
  const inheritedPaths = inherited.map((d) => d.path);
  const ownPaths = attached.map((d) => d.path);

  const rows = buildRows(documents, attached, inheritedPaths);
  const shown = filterRows(rows, filter);
  const shownInherited = filterRows(inherited, filter);
  const tokens = effectiveTokens(knownTokens(documents, attached, inherited), ownPaths, inheritedPaths);
  const visible = new Set(shown.filter((r) => r.attached).map((r) => r.path));

  const attachedRows = shown.filter((r) => r.attached);
  const otherRows = shown.filter((r) => !r.attached);
  const toggle = (path: string, on: boolean) => onChange(setLinked(ownPaths, path, on));
  const step = (path: string, delta: -1 | 1) => {
    const next = stepBy(ownPaths, path, delta, (p) => visible.has(p));
    if (next === ownPaths) return;
    setAnnouncement(t("attachments.moved", { path, position: next.indexOf(path) + 1 }));
    onChange(next);
  };

  const renderOwn = (row: (typeof rows)[number]) => (
    <AttachmentRow
      key={row.path}
      row={row}
      dragging={dragPath === row.path}
      canDrop={row.attached && dragPath !== null && dragPath !== row.path}
      onToggle={(on) => toggle(row.path, on)}
      onDetach={() => toggle(row.path, false)}
      onPreview={() => setPreviewPath(row.path)}
      onStep={(delta) => step(row.path, delta)}
      onDragStart={() => setDragPath(row.path)}
      onDragEnd={() => setDragPath(null)}
      onDrop={() => {
        if (dragPath) onChange(moveTo(ownPaths, dragPath, row.path));
        setDragPath(null);
      }}
    />
  );

  const previewInherited = previewPath !== null && inheritedPaths.includes(previewPath) && !ownPaths.includes(previewPath);

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{title ?? t("attachments.title")}</h2>
        <Badge color="var(--accent-text)" bg="var(--accent-bg)">
          {t("attachments.badge", { attached: attachedCount(rows), total: documents.length })}
        </Badge>
        <div style={s.filter}>
          <Icon.Search size={13} />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("attachments.filterPlaceholder")}
            aria-label={t("attachments.filterPlaceholder")}
            style={s.filterInput}
          />
        </div>
      </div>
      {hint && <p style={s.hint}>{hint}</p>}
      <div style={s.summary}>
        <span data-testid="context-total">{t("attachments.total", { count: tokens })}</span>
        {overSoftCap(tokens) && (
          <span style={s.warn}>{t("attachments.softCap")}</span>
        )}
      </div>
      <p style={s.hint}>{t("attachments.orderHint")}</p>
      {documents.length === 0 && attached.length === 0 && inherited.length === 0 ? (
        <p style={s.empty}>{t("attachments.empty")}</p>
      ) : shown.length === 0 && shownInherited.length === 0 ? (
        <p style={s.empty}>{t("attachments.noMatch")}</p>
      ) : (
        <>
          <ul style={s.list}>{attachedRows.map(renderOwn)}</ul>
          {shownInherited.length > 0 && (
            <section aria-label={t("attachments.fromSkills")}>
              <h3 style={s.sectionTitle}>{t("attachments.fromSkills")}</h3>
              <p style={s.hint}>{t("attachments.inheritHint")}</p>
              <ul style={s.list}>
                {shownInherited.map((d) => (
                  <AttachmentRow
                    key={`${d.skill_id}:${d.path}`}
                    row={{ path: d.path, source: d.source, tokens: d.tokens, attached: false, missing: d.missing }}
                    skillName={d.skill_name}
                    onPreview={() => setPreviewPath(d.path)}
                  />
                ))}
              </ul>
            </section>
          )}
          {afterAttached}
          {otherRows.length > 0 && <ul style={{ ...s.list, marginTop: 6 }}>{otherRows.map(renderOwn)}</ul>}
        </>
      )}
      <span role="status" style={s.srOnly}>
        {announcement}
      </span>
      {previewPath && (
        <PreviewDrawer
          repoId={repoId}
          path={previewPath}
          attached={ownPaths.includes(previewPath)}
          onToggle={previewInherited ? undefined : (on) => toggle(previewPath, on)}
          onClose={() => setPreviewPath(null)}
        />
      )}
    </div>
  );
}
