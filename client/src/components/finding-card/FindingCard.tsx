/* FindingCard — ported from findings.jsx (createElement → TSX).
   Severity icon+label, category, file:line, confidence, markdown rationale +
   suggestion, accept/dismiss actions. Accept/dismiss reflect persisted
   timestamps. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import {
  Icon,
  SEV,
  SeverityBadge,
  CategoryTag,
  MonoLink,
  ConfidenceNum,
  Button,
  Markdown,
  type Severity,
  type Category,
} from "@devdigest/ui";
import type { FindingRecord, FindingActionKind } from "@devdigest/shared";
import { lineLabel } from "@/lib/finding-location";
import { githubBlobUrl } from "@/lib/github-urls";
import { s } from "./styles";

/**
 * The fields the card reads: a `FindingRecord` and an `AgentColumnFinding` both fit.
 * `category` is a plain string: the multi-agent contract does not narrow it, and the card only
 * hands it to a tag that renders nothing for an unknown value.
 */
export type FindingCardFinding = Pick<
  FindingRecord,
  | "id"
  | "severity"
  | "title"
  | "file"
  | "start_line"
  | "end_line"
  | "confidence"
  | "rationale"
  | "suggestion"
  | "accepted_at"
  | "dismissed_at"
> & { category: string };

export function FindingCard({
  f,
  focused,
  defaultExpanded,
  onAction,
  pending,
  repoFullName,
  headSha,
  learnAction,
  evalAction,
}: {
  f: FindingCardFinding;
  focused?: boolean;
  defaultExpanded?: boolean;
  onAction?: (action: FindingActionKind, reply?: string) => void;
  pending?: boolean;
  repoFullName?: string | null;
  headSha?: string | null;
  /** Optional extra action (the "Learn" button); rendered before the eval-case action. */
  learnAction?: React.ReactNode;
  /** The eval-case action; rendered last in the action row. */
  evalAction?: React.ReactNode;
}) {
  const t = useTranslations("prReview");
  const [expanded, setExpanded] = React.useState(defaultExpanded ?? false);
  const sevColor = SEV[f.severity as keyof typeof SEV]?.c ?? "var(--text-muted)";
  const fileHref =
    repoFullName && headSha
      ? githubBlobUrl(repoFullName, headSha, f.file, f.start_line, f.end_line)
      : undefined;
  const accepted = !!f.accepted_at;
  const dismissed = !!f.dismissed_at;
  const muted = accepted || dismissed;

  return (
    <div data-finding-id={f.id} style={s.card(!!focused, sevColor)}>
      <div onClick={() => setExpanded((e) => !e)} style={{ ...s.header, ...s.dimmed(muted) }}>
        <div style={s.badgeWrap}>
          <SeverityBadge severity={f.severity as Severity} compact />
        </div>
        <div style={s.headerMain}>
          <div style={s.titleRow}>
            <span style={s.title(muted, dismissed)}>{f.title}</span>
            <CategoryTag category={f.category as Category} />
            {accepted && <span style={s.acceptedTag}>{t("finding.accepted")}</span>}
            {dismissed && <span style={s.dismissedTag}>{t("finding.dismissed")}</span>}
          </div>
          <div style={s.metaRow}>
            <MonoLink href={fileHref}>
              {f.file}:{lineLabel(f)}
            </MonoLink>
            <ConfidenceNum value={f.confidence} />
          </div>
        </div>
        <Icon.ChevronDown size={16} style={s.chevron(expanded)} />
      </div>

      {expanded && (
        <div style={s.body}>
          <div style={s.dimmed(muted)}>
            <div style={s.prose}>
              <Markdown>{f.rationale}</Markdown>
            </div>
            {f.suggestion && (
              <div style={s.suggestionWrap}>
                <div style={s.suggestionLabel}>{t("finding.suggestedFix")}</div>
                <div style={s.prose}>
                  <Markdown>{f.suggestion}</Markdown>
                </div>
              </div>
            )}
          </div>

          <div style={s.actions}>
            <Button
              kind="secondary"
              size="sm"
              icon="Check"
              disabled={pending}
              active={accepted}
              onClick={() => onAction?.("accept")}
            >
              {t("finding.accept")}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              icon="X"
              disabled={pending}
              active={dismissed}
              onClick={() => onAction?.("dismiss")}
            >
              {t("finding.dismiss")}
            </Button>
            {learnAction}
            {evalAction}
          </div>
        </div>
      )}
    </div>
  );
}
