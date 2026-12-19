/* PromoteConfirm — the question before a compared run becomes the agent's next version (AC-88).
   It names the run, the values that will be saved and that a new version is created, and lists the
   skills that are not restored (or says that none differ). The values come from the run's own
   detail (`GET /eval-runs/:id`): the comparison carries no full prompt, so until the detail is read,
   and when it fails, nothing can be sent. Nothing is sent before the user confirms. A failed save
   stays here as one line (the mutation is `silent`, so no toast repeats it). Escape, the cross and a
   click outside close this dialog only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import type { Agent, AgentEvalPromote, AgentEvalRunSummary, Provider, ReviewStrategy } from "@devdigest/shared";
import { DialogPortal, ErrorLine } from "@/components/eval-case";
import { useEvalRunDetail, usePromoteEvalRun } from "@/lib/hooks/evals";
import { formatVersionLabel } from "@/lib/eval-format";
import { formatDateTime } from "@/lib/format";
import { s } from "./styles";

export interface PromoteConfirmProps {
  run: AgentEvalRunSummary;
  which: "old" | "new";
  promote: AgentEvalPromote;
  onClose: () => void;
  onPromoted: (agent: Agent) => void;
  /**
   * Read the comparison again; resolves to the run's current `promote` state, or null when it could not
   * be read. Called on confirm, before anything is sent: the agent may have changed since the comparison
   * was opened. Without it the state shown is trusted.
   */
  recheck?: () => Promise<AgentEvalPromote | null>;
}

/** The same skill names, in any order. */
const sameNames = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000");

export function PromoteConfirm({ run, which, promote, onClose, onPromoted, recheck }: PromoteConfirmProps) {
  const t = useTranslations("eval");
  const detail = useEvalRunDetail(run.id);
  const save = usePromoteEvalRun();
  const data = detail.data;
  const prompt = data?.snapshot?.system_prompt ?? null;
  const ready = data != null && prompt != null;
  const version = `v${run.agent_version}`;
  const [checking, setChecking] = React.useState(false);
  const [problem, setProblem] = React.useState<"changed" | "skills" | "unread" | null>(null);
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // The list and the agent's version as the user read them when the question opened. A background refetch
  // moves the prop, not these: they move only after the user has been told that the state changed.
  const [shown, setShown] = React.useState({ skills: promote.skills_not_restored, version: promote.agent_version });
  const shownSkills = shown.skills;
  const shownVersion = shown.version;
  const confirm = async () => {
    if (!data || prompt == null || save.isPending || checking) return;
    setProblem(null);
    save.reset();
    if (recheck) {
      setChecking(true);
      let now: AgentEvalPromote | null = null;
      try {
        now = await recheck();
      } catch {
        now = null;
      }
      if (!alive.current) return;
      setChecking(false);
      if (!now || !now.available) {
        setProblem(now ? "changed" : "unread");
        return;
      }
      // Another version: the agent was edited (a third configuration may be current now). The user looks
      // at the fresh state and confirms again.
      if (now.agent_version !== shownVersion) {
        setShown({ skills: now.skills_not_restored, version: now.agent_version });
        setProblem("changed");
        return;
      }
      // The list the user read must be the list that applies: otherwise show the new one and ask again.
      if (!sameNames(now.skills_not_restored, shownSkills)) {
        setShown({ skills: now.skills_not_restored, version: now.agent_version });
        setProblem("skills");
        return;
      }
    }
    // Exactly the four values; never a partial body.
    save.mutate(
      {
        id: data.agent_id,
        patch: {
          provider: data.provider as Provider,
          model: data.model,
          strategy: data.strategy as ReviewStrategy,
          system_prompt: prompt,
          // The version the user saw; the server refuses (409) when the agent is at another one.
          ...(shownVersion != null ? { expected_version: shownVersion } : {}),
        },
      },
      {
        onSuccess: (agent) => onPromoted(agent),
        onError: (error) => {
          if (!alive.current || !(error instanceof ApiError) || error.code !== "agent_version_conflict") return;
          // The refusal names the version it met: the user is told now, so the next confirm starts from it.
          const current = (error.details as { current_version?: unknown } | undefined)?.current_version;
          if (typeof current === "number") setShown((prev) => ({ ...prev, version: current }));
          setProblem("changed");
        },
      },
    );
  };

  let body: React.ReactNode;
  if (detail.isError) {
    body = (
      <>
        <p role="alert" style={s.text}>
          {t("promote.loadFailed")}
        </p>
        <ErrorLine error={detail.error} />
        <div>
          <Button kind="secondary" icon="RefreshCw" onClick={() => void detail.refetch()}>
            {t("common.retry")}
          </Button>
        </div>
      </>
    );
  } else if (!data) {
    body = (
      <p role="status" style={s.muted}>
        {t("common.loading")}
      </p>
    );
  } else if (prompt == null) {
    body = (
      <p role="alert" style={s.text}>
        {t("promote.noSnapshot")}
      </p>
    );
  } else {
    body = (
      <>
        <p style={s.text}>
          {t("promote.intro", {
            which: t(`promote.which.${which}`),
            version: formatVersionLabel(run.agent_version, run.fingerprint),
            time: formatDateTime(run.started_at),
            agent: run.agent_name,
          })}
        </p>
        <div>
          <p style={s.muted}>{t("promote.saved")}</p>
          <ul style={s.list}>
            <li>{t("promote.provider", { value: data.provider })}</li>
            <li>{t("promote.model", { value: data.model })}</li>
            <li>{t("promote.strategy", { value: data.strategy })}</li>
            <li>{t("promote.promptReplaced")}</li>
          </ul>
        </div>
        <p style={s.text}>{t("promote.newVersion")}</p>
        <div>
          <p style={{ ...s.text, fontWeight: 600 }}>{t("promote.skillsNotRestored")}</p>
          {shownSkills.length > 0 ? (
            <>
              <p style={s.muted}>{t("promote.skillsDiffer")}</p>
              <ul style={s.list}>
                {shownSkills.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </>
          ) : (
            <p style={s.muted}>{t("promote.skillsSame")}</p>
          )}
        </div>
      </>
    );
  }

  return (
    <DialogPortal>
      <Modal
        width={520}
        title={t("promote.title", { version })}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            {problem && (
              <p role="alert" style={s.text}>
                {t(problem === "changed" ? "promote.changedSince" : problem === "skills" ? "promote.skillsChanged" : "promote.recheckFailed")}
              </p>
            )}
            {save.isError && problem !== "changed" && (
              <div>
                <ErrorLine error={save.error} />
                <p style={s.muted}>{t("promote.saveFailedHint")}</p>
              </div>
            )}
            <div style={s.buttons}>
              <Button kind="ghost" autoFocus onClick={onClose}>
                {t("common.cancel")}
              </Button>
              {/* aria-disabled, not disabled: a focused button that turns disabled drops the focus to <body>. */}
              <Button
                kind="primary"
                data-role="confirm-promote"
                aria-disabled={!ready || save.isPending || checking || undefined}
                aria-busy={save.isPending || checking || undefined}
                onClick={() => void confirm()}
              >
                {save.isPending || checking ? t("promote.saving") : t("promote.confirm")}
              </Button>
            </div>
          </div>
        }
      >
        <div style={s.body}>{body}</div>
      </Modal>
    </DialogPortal>
  );
}
