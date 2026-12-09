/* BriefBanner — the head of the PR Brief: the newest review's verdict, counts and score (when
   the PR has a review), the brief's summary, its cost, and the refresh button at the right.
   All text is rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, CircularScore, Icon, Skeleton } from "@devdigest/ui";
import type { PrBrief } from "@devdigest/shared";
import { VERDICT_META } from "@/app/repos/[repoId]/pulls/[number]/constants";
import type { ReviewBannerFacts } from "@/app/repos/[repoId]/pulls/[number]/review-summary";
import { formatBriefCost } from "../../helpers";
import { s } from "./styles";

interface BriefBannerProps {
  brief: PrBrief;
  /** The PR changed after the brief was generated. */
  stale: boolean;
  /** The newest review's numbers; null when the PR has no review. */
  facts: ReviewBannerFacts | null;
  /** A generation is running: the summary shows a skeleton and refresh is off. */
  pending: boolean;
  onRefresh: () => void;
}

export function BriefBanner({ brief, stale, facts, pending, onRefresh }: BriefBannerProps) {
  const t = useTranslations("brief");
  const verdict = facts?.verdict ? VERDICT_META[facts.verdict] : null;
  const VerdictIcon = verdict ? Icon[verdict.icon] : null;
  const { meta } = brief;
  return (
    <section aria-label={t("banner.label")} style={s.wrap}>
      {verdict && VerdictIcon && (
        <div style={s.iconBox(verdict.bg, verdict.c)}>
          <VerdictIcon size={22} />
        </div>
      )}
      <div style={s.main}>
        {facts && (
          <div style={s.titleRow}>
            {verdict && (
              <span style={s.label(verdict.c)}>{t(`banner.verdict.${verdict.labelKey}`)}</span>
            )}
            <Badge color="var(--text-secondary)">
              {t("banner.findings", { count: facts.findingsCount })}
              {facts.blockers > 0 ? ` · ${t("banner.blockers", { count: facts.blockers })}` : ""}
            </Badge>
          </div>
        )}
        {pending ? (
          <div role="status" aria-label={t("section.generating")} style={s.skeleton}>
            <Skeleton height={14} width="90%" />
            <Skeleton height={14} width="60%" />
          </div>
        ) : (
          <p style={s.summary}>{brief.summary}</p>
        )}
        {stale && (
          <div style={s.outdated}>
            <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
              {t("banner.outdated")}
            </Badge>
            <span>{t("banner.outdatedNotice")}</span>
          </div>
        )}
        <div style={s.cost}>{formatBriefCost(meta.cost_usd, meta.tokens_in, meta.tokens_out)}</div>
      </div>
      {facts?.score != null && (
        <div style={s.scoreCol}>
          <CircularScore score={facts.score} size={52} stroke={5} />
          <span style={s.scoreLabel}>{t("banner.prScore")}</span>
        </div>
      )}
      <div style={s.refresh}>
        <Button
          size="sm"
          icon="RefreshCw"
          aria-label={t("banner.refresh")}
          title={t("banner.refresh")}
          disabled={pending}
          onClick={onRefresh}
        />
      </div>
    </section>
  );
}
