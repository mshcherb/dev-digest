"use client";

import { useTranslations } from "next-intl";
import { Markdown, Skeleton } from "@devdigest/ui";
import type { ProjectDocumentDetail } from "@/lib/types";
import { s } from "./styles";

/** Read-only view of one project document: path, source label, tokens, usage and rendered Markdown. */
export function DocumentPreview({
  document,
  isLoading,
  isError,
}: {
  document: ProjectDocumentDetail | undefined;
  isLoading?: boolean;
  isError?: boolean;
}) {
  const t = useTranslations("context");
  if (isError) return <p role="alert" style={s.note}>{t("preview.loadError")}</p>;
  if (isLoading || !document) {
    return (
      <div style={s.root} aria-busy="true">
        <Skeleton height={18} width="50%" />
        <Skeleton height={14} />
        <Skeleton height={14} width="80%" />
      </div>
    );
  }
  return (
    <article style={s.root}>
      <div className="mono" style={s.path}>{document.path}</div>
      <div style={s.meta}>
        <span style={s.label}>{t(`sources.${document.source}`)}</span>
        <span>{t("tokens", { count: document.tokens })}</span>
        <span>
          {t("preview.usedBy", { agents: document.used_by.agents, skills: document.used_by.skills })}
        </span>
      </div>
      <div style={s.body}>
        <Markdown>{document.text}</Markdown>
      </div>
    </article>
  );
}
