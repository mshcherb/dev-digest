/* ConfigureRun — step 1 picks the pull request, then the agents (each card with an estimate from its last
   10 done local runs), then starts ONE multi-agent run and opens its results. The estimates are a hint:
   when they cannot be loaded the run is still allowed. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { useAgents } from "@/lib/hooks/agents";
import { usePullDetail, usePulls } from "@/lib/hooks/core";
import { useRunEstimates } from "@/lib/hooks/multi-agent";
import { useRunReview } from "@/lib/hooks/reviews";
import { useActiveRepo } from "@/lib/repo-context";
import { formatUsd } from "@/lib/format";
import { MAX_AGENTS_PER_RUN, isOverLimit, selectedInListOrder, toggleAll, toggleId } from "@/lib/agent-selection";
import { PARALLEL_CAP, canRun, captionFor, pickablePulls, runLabel, toSeconds, totalEstimate } from "./helpers";
import { s } from "./styles";

export function ConfigureRun({ initialPrId }: { initialPrId: string | null }) {
  const t = useTranslations("multiAgentReview.configure");
  const tc = useTranslations("multiAgentReview.breadcrumb");
  const router = useRouter();
  const { repoId } = useActiveRepo();
  const { data: pulls, isLoading: pullsLoading } = usePulls(repoId);
  const { data: agents, isLoading: agentsLoading } = useAgents();
  const estimates = useRunEstimates();
  const start = useRunReview();

  const [prId, setPrId] = React.useState<string | null>(initialPrId);
  // null = untouched: the enabled agents are selected.
  const [picked, setPicked] = React.useState<Set<string> | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const options = pickablePulls(pulls);
  // A PR that is not in the active repository's list (deep link) is loaded on its own and shown.
  const inList = !!prId && options.some((p) => p.id === prId);
  const extra = usePullDetail(prId && !inList && !pullsLoading ? prId : null).data;
  const chosenPr = options.find((p) => p.id === prId) ?? (extra && extra.id === prId ? extra : null);

  const all = agents ?? [];
  const ids = all.map((a) => a.id);
  const selected = picked ?? new Set(all.filter((a) => a.enabled).map((a) => a.id));
  const chosen = selectedInListOrder(ids, selected);
  const byAgent = new Map((estimates.data ?? []).map((e) => [e.agent_id, e]));
  const unavailable = estimates.isError;
  const total = totalEstimate(chosen.map((id) => byAgent.get(id)), PARALLEL_CAP);
  const over = isOverLimit(chosen.length);
  const label = runLabel(chosen.length);
  const status = chosenPr?.status;

  const run = async () => {
    if (!prId) return;
    setError(null);
    try {
      const res = await start.mutateAsync({ prId, agentIds: chosen });
      router.push(res.multi_run_id ? `/multi-agent-review/${res.multi_run_id}` : "/multi-agent-review");
    } catch (e) {
      // The selection and the page stay as they are, so the user can try again.
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const costText = (usd: number | null) => (usd == null ? t("caption.costUnknown") : formatUsd(usd));

  return (
    <AppShell crumb={[{ label: tc("root"), href: "/multi-agent-review" }, { label: tc("configure") }]}>
      <div style={s.root}>
        <div>
          <h1 style={s.h1}>{t("title")}</h1>
          <p style={s.subtitle}>{t("subtitle")}</p>
        </div>

        <section style={s.section} aria-label={t("prStep")}>
          <span style={s.sectionTitle}>{t("prStep")}</span>
          <select
            aria-label={t("prLabel")}
            style={s.select}
            value={prId ?? ""}
            onChange={(e) => setPrId(e.target.value || null)}
          >
            <option value="">{pullsLoading ? t("prLoading") : t("prPlaceholder")}</option>
            {chosenPr && !inList && (
              <option value={chosenPr.id ?? ""}>
                #{chosenPr.number} {chosenPr.title}
              </option>
            )}
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.number} {p.title}
              </option>
            ))}
          </select>
          {!prId && <span style={s.hint}>{t("pickPrFirst")}</span>}
          {!pullsLoading && options.length === 0 && !chosenPr && <span style={s.hint}>{t("prNone")}</span>}
          {(status === "merged" || status === "closed") && (
            <span style={s.warning}>
              <Icon.AlertTriangle size={13} />
              {t("mergedWarning", { status })}
            </span>
          )}
        </section>

        <section style={s.section} aria-label={t("agentsStep")}>
          <span style={s.sectionTitle}>{t("agentsStep")}</span>
          {agentsLoading ? (
            <span style={s.hint}>{t("agentsLoading")}</span>
          ) : all.length === 0 ? (
            <span style={s.hint}>
              {t("noAgents")} <Link href="/agents">{t("noAgentsLink")}</Link>
            </span>
          ) : (
            <>
              <span style={s.bulk}>
                <Button size="sm" kind="ghost" onClick={() => setPicked(toggleAll(ids, new Set()))}>
                  {t("selectAll")}
                </Button>
                <Button size="sm" kind="ghost" onClick={() => setPicked(new Set())}>
                  {t("clearAll")}
                </Button>
              </span>
              <div style={s.cards}>
                {all.map((a) => {
                  const caption = captionFor(byAgent.get(a.id), unavailable);
                  return (
                    <div key={a.id} style={{ ...s.card, ...(selected.has(a.id) ? s.cardSelected : null) }}>
                      <Checkbox
                        checked={selected.has(a.id)}
                        onChange={() => setPicked(toggleId(selected, a.id))}
                        label={a.name}
                      />
                      {a.description && <span style={s.description}>{a.description}</span>}
                      <span style={s.caption}>
                        {caption.kind === "estimate"
                          ? t("caption.estimate", { seconds: caption.seconds, cost: costText(caption.costUsd) })
                          : caption.kind === "noHistory"
                            ? t("caption.noHistory")
                            : t("caption.unavailable")}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {over && (
            <span role="alert" style={s.error}>
              {t("overLimit", { max: MAX_AGENTS_PER_RUN })}
            </span>
          )}
        </section>

        {chosen.length > 0 && !unavailable && (
          <div style={s.total} data-testid="total-estimate">
            <span>
              {t("total.label")}:{" "}
              {t("total.value", { seconds: toSeconds(total.durationMs), cost: costText(total.costUsd) })}
            </span>
            {total.withoutHistory > 0 && (
              <span style={s.totalNote}>{t("total.withoutHistory", { count: total.withoutHistory })}</span>
            )}
            {total.costUnknown > 0 && (
              <span style={s.totalNote}>{t("total.costUnknown", { count: total.costUnknown })}</span>
            )}
            <span style={s.totalNote}>{t("total.cap", { cap: PARALLEL_CAP })}</span>
          </div>
        )}

        <div style={s.footer}>
          {error && (
            <span role="alert" style={s.error}>
              {t("startFailed", { message: error })}
            </span>
          )}
          <Button
            kind="primary"
            icon="Play"
            loading={start.isPending}
            disabled={!canRun(prId, chosen.length, start.isPending)}
            onClick={run}
          >
            {label.kind === "select"
              ? t("run.selectAgents")
              : label.kind === "one"
                ? t("run.runOne")
                : t("run.runMany", { count: label.count })}
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
