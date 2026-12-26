/* RunAgentsPicker — the PR page's "Run Review" control. Lists every agent with a checkbox (enabled ones
   preselected); two or more agents start one multi-agent run and open its results, exactly one starts a
   plain single-agent run and stays on the page. Rendered through AnchoredPopover so the sticky header and
   scroll containers cannot clip it. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon } from "@devdigest/ui";
import { AnchoredPopover } from "@/components/anchored-popover";
import { useAgents } from "@/lib/hooks/agents";
import { useRunReview } from "@/lib/hooks/reviews";
import { MAX_AGENTS_PER_RUN, selectedInListOrder, toggleAll, toggleId } from "@/lib/agent-selection";
import { isMultiRun, runButtonState } from "./helpers";
import { s } from "./styles";

export function RunAgentsPicker({
  prId,
  size = "sm",
  kind = "primary",
  warnMerged = false,
  onRunStart,
  onRunsStarted,
  onRunSettled,
}: {
  prId: string;
  size?: "sm" | "md" | "lg";
  kind?: "primary" | "secondary";
  /** PR is already merged/closed: warn, but still allow the run. */
  warnMerged?: boolean;
  /** Fired the moment a single-agent run is kicked off (before it completes). */
  onRunStart?: () => void;
  onRunsStarted?: (runIds: string[]) => void;
  /** Fired when the single-agent run request settles (success or error). */
  onRunSettled?: () => void;
}) {
  const t = useTranslations("prReview");
  const router = useRouter();
  const { data: agents } = useAgents();
  const run = useRunReview();
  const anchorRef = React.useRef<HTMLSpanElement>(null);
  const [open, setOpen] = React.useState(false);
  // null = untouched: the enabled agents are selected.
  const [picked, setPicked] = React.useState<Set<string> | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const all = agents ?? [];
  const ids = all.map((a) => a.id);
  const selected = picked ?? new Set(all.filter((a) => a.enabled).map((a) => a.id));
  const chosen = selectedInListOrder(ids, selected);
  const state = runButtonState(chosen.length, all.find((a) => a.id === chosen[0])?.name ?? null);

  const start = async () => {
    setError(null);
    if (isMultiRun(chosen.length)) {
      try {
        const res = await run.mutateAsync({ prId, agentIds: chosen });
        setOpen(false);
        router.push(
          res.multi_run_id ? `/multi-agent-review/${res.multi_run_id}` : "/multi-agent-review",
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    onRunStart?.();
    setOpen(false);
    try {
      const res = await run.mutateAsync({ prId, agentId: chosen[0] });
      onRunsStarted?.(res.runs.map((r) => r.run_id));
    } finally {
      onRunSettled?.();
    }
  };

  const label =
    state.kind === "single"
      ? t("runReview.runAgent", { name: state.name })
      : state.kind === "multi" || state.kind === "overLimit"
        ? t("runReview.runMulti", { count: state.count })
        : t("runReview.selectAgents");

  return (
    <>
      <span
        ref={anchorRef}
        style={s.anchor}
        title={warnMerged ? t("runReview.mergedTooltip") : undefined}
      >
        <Button
          kind={kind}
          size={size}
          iconRight="ChevronDown"
          icon="Sparkles"
          loading={run.isPending}
          aria-expanded={open}
          aria-haspopup="dialog"
          style={warnMerged ? { opacity: 0.6 } : undefined}
          onClick={() => setOpen((v) => !v)}
        >
          {run.isPending ? t("runReview.running") : t("runReview.runReview")}
        </Button>
      </span>
      {open && (
        <AnchoredPopover
          anchorRef={anchorRef}
          align="end"
          role="dialog"
          aria-label={t("runReview.agentsLabel")}
          style={s.popover}
          onClick={(e) => e.stopPropagation()}
        >
          {warnMerged && (
            <span style={s.warning}>
              <Icon.AlertTriangle size={13} />
              {t("runReview.mergedWarning")}
            </span>
          )}
          {all.length === 0 ? (
            <span style={s.empty}>
              {t("runReview.noAgents")}
              <Link href="/agents">{t("runReview.createAgent")}</Link>
            </span>
          ) : (
            <>
              <span style={s.bulk}>
                <Button size="sm" kind="ghost" onClick={() => setPicked(toggleAll(ids, new Set()))}>
                  {t("runReview.selectAll")}
                </Button>
                <Button size="sm" kind="ghost" onClick={() => setPicked(new Set())}>
                  {t("runReview.clear")}
                </Button>
              </span>
              <span style={s.list}>
                {all.map((a) => (
                  <span key={a.id} style={s.agentRow}>
                    <Checkbox
                      checked={selected.has(a.id)}
                      onChange={() => setPicked(toggleId(selected, a.id))}
                      label={a.name}
                    />
                    <span style={s.agentHint}>
                      {a.enabled ? a.model : `${a.model} · ${t("runReview.disabledSuffix")}`}
                    </span>
                  </span>
                ))}
              </span>
            </>
          )}
          <span style={s.footer}>
            {state.kind === "overLimit" && (
              <span role="alert" style={s.error}>
                {t("runReview.overLimit", { max: MAX_AGENTS_PER_RUN })}
              </span>
            )}
            {error && (
              <span role="alert" style={s.error}>
                {error}
              </span>
            )}
            <Button kind="primary" size="sm" disabled={state.disabled || run.isPending} onClick={start}>
              {label}
            </Button>
            <Button kind="ghost" size="sm" onClick={() => router.push(`/multi-agent-review/new?pr=${prId}`)}>
              {t("runReview.configureAgents")}
            </Button>
          </span>
        </AnchoredPopover>
      )}
    </>
  );
}
