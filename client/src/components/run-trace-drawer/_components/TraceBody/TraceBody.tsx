/* TraceBody — the Trace tab content: Configuration, Stats, Findings, Prompt
   assembly, Tool calls, and Raw output sections for one persisted RunTrace. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { RunTrace, FindingRecord } from "@devdigest/shared";
import { PROMPT_COLORS } from "../../constants";
import { formatTokenFlow, formatUsd } from "@/lib/format";
import { formatSeconds, promptRecorded } from "../../helpers";
import { s } from "../../styles";
import { TraceSection } from "../TraceSection";
import { ToolCallRow } from "../ToolCallRow";
import { PromptBlock } from "../PromptBlock";
import { FindingsSection } from "../FindingsSection";
import { Row, Stat } from "../atoms";

const SKIP_REASON_KEY = {
  missing: "missing",
  unreadable: "unreadable",
  "too large": "tooLarge",
  refused: "refused",
  "over budget": "overBudget",
} as const satisfies Record<NonNullable<RunTrace["specs_skipped"]>[number]["reason"], string>;

export function TraceBody({ trace, findings }: { trace: RunTrace; findings: FindingRecord[] }) {
  const t = useTranslations("runs");
  const stats = trace.stats;
  const skipped = trace.specs_skipped ?? [];
  const tokensByPath = new Map((trace.specs_read_tokens ?? []).map((d) => [d.path, d.tokens]));
  return (
    <>
      <TraceSection icon="Settings" title={t("trace.configuration")}>
        <div style={s.configList}>
          <Row label={t("trace.config.model")}>
            <span className="mono" style={s.configModel}>
              {trace.config.model}
            </span>
          </Row>
          <Row label={t("trace.config.provider")}>
            <span className="mono" style={s.configProvider}>
              {trace.config.provider ?? "—"}
            </span>
          </Row>
          {trace.config.skills != null && (
            <Row label={t("trace.config.skillsLoaded")}>
              <div style={s.badgesWrap}>
                {trace.config.skills.length === 0 ? (
                  <span style={s.specsNone}>{t("trace.config.none")}</span>
                ) : (
                  trace.config.skills.map((name, i) => (
                    <Badge key={i} mono color="var(--text-secondary)">
                      {name}
                    </Badge>
                  ))
                )}
              </div>
            </Row>
          )}
          <Row label={t("trace.config.memoryPulled")}>
            <span>{t("trace.config.items", { count: trace.memory_pulled.length })}</span>
          </Row>
          <Row label={t("trace.config.specsRead")}>
            <div style={s.specsCol}>
              {trace.specs_read.length === 0 && skipped.length === 0 && (
                <span style={s.specsNone}>{t("trace.config.none")}</span>
              )}
              {trace.specs_read.map((sp, i) => {
                const tokens = tokensByPath.get(sp);
                return (
                  <span key={i} style={s.specLine}>
                    <span className="mono" style={s.spec}>
                      {sp}
                    </span>
                    {tokens != null && (
                      <span className="tnum" style={s.specTokens}>
                        {t("trace.config.specTokens", { count: tokens })}
                      </span>
                    )}
                  </span>
                );
              })}
              {trace.specs_read.length > 0 && trace.specs_tokens != null && (
                <span className="tnum" style={s.specsTotal}>
                  {t("trace.config.specsTotal", { count: trace.specs_tokens })}
                </span>
              )}
              {skipped.length > 0 && (
                <div style={s.specsCol}>
                  <span style={s.specsSkippedTitle}>{t("trace.config.specsSkipped")}</span>
                  {skipped.map((sk, i) => (
                    <span key={i} style={s.specLine}>
                      <span className="mono" style={s.spec}>
                        {sk.path}
                      </span>
                      <span style={s.specsSkippedReason}>{t(`trace.config.skipReason.${SKIP_REASON_KEY[sk.reason]}`)}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Row>
        </div>
      </TraceSection>

      <TraceSection
        icon="Gauge"
        title={t("trace.stats")}
        right={
          <Badge color="var(--ok)" bg="var(--ok-bg)" icon="Check">
            {stats.grounding}
          </Badge>
        }
      >
        <div style={s.statsRow}>
          <Stat label={t("trace.stat.duration")} val={formatSeconds(stats.duration_ms)} />
          <Stat label={t("trace.stat.tokens")} val={formatTokenFlow(stats.tokens_in, stats.tokens_out)} />
          <Stat label={t("trace.stat.cost")} val={formatUsd(stats.cost_usd)} />
          <Stat label={t("trace.stat.findings")} val={stats.findings} />
        </div>
      </TraceSection>

      <FindingsSection findings={findings} />

      {trace.grounding_dropped && (
        <TraceSection
          icon="AlertOctagon"
          title={t("trace.groundingDropped")}
          right={<Badge color="var(--text-muted)">{trace.grounding_dropped.length}</Badge>}
        >
          {trace.grounding_dropped.length === 0 ? (
            <span style={s.noToolCalls}>{t("trace.noneDropped")}</span>
          ) : (
            <div style={s.droppedList}>
              {trace.grounding_dropped.map((d, i) => (
                <div key={i} style={s.droppedRow}>
                  <span className="mono" style={s.droppedLoc}>
                    {d.file}:{d.line}
                  </span>
                  <span style={s.droppedTitle}>{d.title}</span>
                  <span style={s.droppedReason}>{d.reason}</span>
                </div>
              ))}
            </div>
          )}
        </TraceSection>
      )}

      <TraceSection icon="FileText" title={t("trace.promptAssembly")}>
        {trace.config.source === "ci" && !promptRecorded(trace.prompt_assembly) ? (
          <span style={s.noToolCalls}>{t("trace.promptNotRecorded")}</span>
        ) : (
          <>
            <PromptBlock label={t("trace.prompt.system")} text={trace.prompt_assembly.system} color={PROMPT_COLORS.system} />
            {trace.prompt_assembly.intent != null && (
              <PromptBlock label={t("trace.prompt.intent")} text={trace.prompt_assembly.intent} color={PROMPT_COLORS.intent} />
            )}
            {trace.prompt_assembly.skills != null && (
              <PromptBlock
                label={t("trace.prompt.skills")}
                text={trace.prompt_assembly.skills}
                color={PROMPT_COLORS.skills}
                meta={
                  trace.prompt_assembly.skills_tokens != null
                    ? t("trace.prompt.tokens", { count: trace.prompt_assembly.skills_tokens })
                    : undefined
                }
              />
            )}
            {trace.prompt_assembly.memory != null && (
              <PromptBlock label={t("trace.prompt.memory")} text={trace.prompt_assembly.memory} color={PROMPT_COLORS.memory} />
            )}
            {trace.prompt_assembly.repo_map != null && (
              <PromptBlock label={t("trace.prompt.repoMap")} text={trace.prompt_assembly.repo_map} color={PROMPT_COLORS.repoMap} />
            )}
            {trace.prompt_assembly.specs != null && (
              <PromptBlock
                label={t("trace.prompt.specs")}
                text={trace.prompt_assembly.specs}
                color={PROMPT_COLORS.specs}
                meta={trace.specs_tokens != null ? t("trace.prompt.tokens", { count: trace.specs_tokens }) : undefined}
              />
            )}
            {trace.prompt_assembly.callers != null && (
              <PromptBlock label={t("trace.prompt.callers")} text={trace.prompt_assembly.callers} color={PROMPT_COLORS.callers} />
            )}
            <PromptBlock label={t("trace.prompt.user")} text={trace.prompt_assembly.user} color={PROMPT_COLORS.user} />
          </>
        )}
      </TraceSection>

      <TraceSection
        icon="Wrench"
        title={t("trace.toolCalls")}
        right={<Badge color="var(--text-muted)">{trace.tool_calls.length}</Badge>}
      >
        {trace.tool_calls.length === 0 ? (
          <span style={s.noToolCalls}>{t("trace.noToolCalls")}</span>
        ) : (
          trace.tool_calls.map((tc, i) => <ToolCallRow key={i} tc={tc} />)
        )}
      </TraceSection>

      <TraceSection icon="Code" title={t("trace.rawOutput")} defaultOpen={false}>
        <pre className="mono" style={s.rawPre}>
          {trace.raw_output || "—"}
        </pre>
      </TraceSection>
    </>
  );
}
