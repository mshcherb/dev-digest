/* CaseDialog — one saved eval case: view, edit (the Case Editor: name, note, PR text, diff,
   expectations), Confirm (a draft), "Run case" (a confirmed case without unsaved edits, with its latest
   result) and Delete (after a question). The dialog is portalled to <body> (see DialogPortal). A
   refetch never replaces an open edit: the draft lives in its own state from "Edit" until Save or
   Cancel. `hasUnsavedEdits` says whether that draft differs from the saved case. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { AgentEvalCase } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  useAgentEvalCases,
  useAgentEvalRuns,
  useConfirmEvalCase,
  useDeleteEvalCase,
  useEvalCase,
  useUpdateEvalCase,
} from "@/lib/hooks/evals";
import { evalMessageKey } from "@/lib/eval-format";
import { formatDateTime } from "@/lib/format";
import { useCachedAgentName } from "@/lib/hooks/agents";
import { DialogPortal, ErrorLine, PendingButton } from "../dialog";
import { useDiscardGuard } from "../DiscardGuard";
import {
  CaseForm,
  emptyFileIndex,
  ExpectationInputError,
  formValueOf,
  hasUnsavedEdits as differs,
  shownRejection,
  updateBody,
  type CaseFormValue,
} from "../CaseForm";
import { ExpectationFields } from "../ExpectationFields";
import { FrozenDiff } from "../FrozenDiff";
import { InputTabs } from "../InputTabs";
import { LatestResult } from "../LatestResult";
import { s } from "../styles";

type Draft = CaseFormValue;

const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

export function CaseDialog({
  caseId,
  onClose,
  onDeleted,
  initialEditing = false,
  onRunCase,
}: {
  caseId: string;
  /** Open straight in edit mode (the row's Edit); a deep link or a reload opens the read-only view. */
  initialEditing?: boolean;
  /** Close button, Escape, Close, and after a delete (after `onDeleted`). */
  onClose: () => void;
  /** The case was deleted; fires before `onClose`. */
  onDeleted?: () => void;
  /**
   * Offer "Run case": the caller opens the single-run start (with its cost question) for this case.
   * Without it the dialog shows no run button.
   */
  onRunCase?: (c: AgentEvalCase) => void;
}) {
  const t = useTranslations("eval");
  const [deleted, setDeleted] = React.useState(false);
  const query = useEvalCase(deleted ? null : caseId);
  const update = useUpdateEvalCase(caseId);
  const confirm = useConfirmEvalCase();
  const remove = useDeleteEvalCase();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [asking, setAsking] = React.useState(false);
  // The last failed action: its error, and the draft as it was sent (a rejection of the diff or of an
  // expectation is shown only while that part is unchanged). The signal moves the focus to the error.
  const [fail, setFail] = React.useState<{
    error: unknown;
    at: Draft | null;
  } | null>(null);
  const [failSignal, setFailSignal] = React.useState(0);
  const actionError = fail?.error ?? null;
  const setActionError = (error: unknown) => {
    setFail(error == null ? null : { error, at: draft });
    if (error != null) setFailSignal((n) => n + 1);
  };
  const footerRef = React.useRef<HTMLDivElement>(null);
  const wasAsking = React.useRef(false);

  // After "No" the focus returns to Delete, which was hidden while the question stood.
  React.useEffect(() => {
    if (wasAsking.current && !asking && !deleted) {
      footerRef.current?.querySelector<HTMLElement>("[data-role=delete]")?.focus();
    }
    wasAsking.current = asking;
  }, [asking, deleted]);

  // "Edit" on a row goes straight to the fields, once, as soon as the case is read; the first field
  // takes the focus (`autoFocus`). Later refetches never reopen it after Cancel or Save.
  const openEditing = React.useRef(initialEditing);
  const loaded = query.data;
  React.useEffect(() => {
    if (!openEditing.current || !loaded) return;
    openEditing.current = false;
    setDraft(formValueOf(loaded));
  }, [loaded]);

  // One value for "the user typed something that is not saved" (the dialog asks before dropping it).
  const hasUnsavedEdits = loaded != null && draft != null && differs(formValueOf(loaded), draft);
  // Edits that are being sent are not unsaved; if the save fails after the dialog closed, a toast says so.
  const guard = useDiscardGuard(hasUnsavedEdits && !update.isPending);

  // The latest result and the run state belong to a confirmed case only (a draft never runs).
  const resultAgentId = loaded?.state === "confirmed" ? loaded.agent_id : null;
  const agentName = useCachedAgentName(loaded?.agent_id);
  const cases = useAgentEvalCases(resultAgentId);
  const runs = useAgentEvalRuns(resultAgentId);

  if (deleted) return null;

  const data = query.data;
  const busy = update.isPending || confirm.isPending || remove.isPending;

  // 404 on the case, even on a refetch behind data: nothing left to show or retry (AC-64).
  if (isNotFound(query.error)) {
    return (
      <DialogPortal>
        <Modal
          width={560}
          title={t("caseDialog.titleShort")}
          onClose={onClose}
          footer={
            <div style={s.buttons}>
              <Button kind="secondary" onClick={onClose}>
                {t("common.close")}
              </Button>
            </div>
          }
        >
          <div style={s.body}>
            <div role="alert" style={s.muted}>
              {t("caseDialog.gone")}
            </div>
          </div>
        </Modal>
      </DialogPortal>
    );
  }

  const startEdit = (c: AgentEvalCase) => {
    setActionError(null);
    setDraft(formValueOf(c));
  };
  const saveEdit = () => {
    if (!data || !draft || draft.name.trim() === "" || draft.diff.trim() === "" || update.isPending) return;
    const empty = emptyFileIndex(draft.expectations);
    if (empty != null) {
      // Checked here: the server would only answer "some values are not valid".
      setActionError(new ExpectationInputError(empty));
      return;
    }
    setActionError(null);
    update.mutate(updateBody(formValueOf(data), draft), {
      onSuccess: () => setDraft(null),
      onError: setActionError,
    });
  };
  const doConfirm = () => {
    setActionError(null);
    confirm.mutate(caseId, { onError: setActionError });
  };
  const doDelete = () => {
    setActionError(null);
    remove.mutate(caseId, {
      onSuccess: () => {
        setDeleted(true);
        onDeleted?.();
        onClose();
      },
      onError: (e) => {
        setAsking(false);
        setActionError(e);
      },
    });
  };

  const shown = fail && draft ? shownRejection(fail.error, fail.at ?? draft, draft) : null;

  const latest = cases.data?.cases.find((c) => c.id === caseId)?.latest ?? null;
  const running = runs.data?.runs.some((r) => r.status === "running") ?? false;
  // Why "Run case" is not available now, in words; null when it is.
  let runBlocker: string | null = null;
  if (data) {
    if (data.state === "draft") runBlocker = t("tab.runDraftHint");
    else if (hasUnsavedEdits) runBlocker = t("caseDialog.runUnsaved");
    else if (runs.isError) runBlocker = t("caseDialog.runStateFailed");
    else if (!runs.data) runBlocker = t("common.loading");
    else if (running) runBlocker = t("tab.runInProgress");
  }
  const runReasonId = `eval-case-run-reason-${caseId}`;
  const runReason =
    data && onRunCase && runBlocker ? (
      <div id={runReasonId} data-role="run-reason" style={s.muted}>
        {runBlocker}
      </div>
    ) : null;
  const runButton =
    data && onRunCase ? (
      <Button
        kind="secondary"
        icon="Play"
        data-role="run-case"
        disabled={runBlocker != null || busy}
        aria-describedby={runBlocker ? runReasonId : undefined}
        onClick={() => onRunCase(data)}
      >
        {t("caseDialog.runCase")}
      </Button>
    ) : null;

  // The last-run strip: the latest result of a confirmed case, at the bottom of the right column.
  const latestStrip =
    data && data.state === "confirmed" ? (
      <section style={s.strip} data-role="latest-result">
        <h3 style={s.heading}>{t("caseDialog.latestHeading")}</h3>
        {running && (
          <div role="status" style={s.note}>
            {t("caseDialog.latestRunning")}
          </div>
        )}
        {cases.isError ? (
          <div style={s.field}>
            <div role="alert" style={s.error}>
              {t("caseDialog.latestFailed")}
            </div>
            <div>
              <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => void cases.refetch()}>
                {t("common.retry")}
              </Button>
            </div>
          </div>
        ) : !cases.data ? (
          <div role="status" style={s.muted}>
            {t("caseDialog.latestLoading")}
          </div>
        ) : (
          <div style={s.chips}>
            <LatestResult latest={latest} />
            {latest?.edited_since && <span style={s.muted}>{t("tab.editedSince")}</span>}
            {latest && (
              <span style={s.muted}>
                {t("caseDialog.latestStarted", {
                  time: formatDateTime(latest.started_at),
                })}
              </span>
            )}
            {latest && (
              <Link href={`/eval/runs/${latest.run_id}`} style={s.link}>
                {t("caseDialog.latestOpenRun")}
              </Link>
            )}
          </div>
        )}
      </section>
    ) : null;

  let footer: React.ReactNode = (
    <div style={s.buttons}>
      <Button kind="secondary" onClick={onClose}>
        {t("common.close")}
      </Button>
    </div>
  );
  if (data && draft) {
    footer = (
      <div style={s.footer}>
        {shown?.other != null && <ErrorLine error={shown.other} focusSignal={failSignal} />}
        {runReason}
        <div style={s.buttons}>
          <Button
            kind="ghost"
            disabled={update.isPending}
            onClick={() =>
              guard.run(() => {
                setDraft(null);
                setActionError(null);
              })
            }
          >
            {t("common.cancel")}
          </Button>
          {runButton}
          <PendingButton
            kind="primary"
            pending={update.isPending}
            disabled={draft.name.trim() === "" || draft.diff.trim() === ""}
            onClick={saveEdit}
          >
            {update.isPending ? t("common.saving") : t("common.save")}
          </PendingButton>
        </div>
      </div>
    );
  } else if (data) {
    footer = (
      <div style={s.footer} ref={footerRef}>
        {actionError != null && <ErrorLine error={actionError} focusSignal={failSignal} />}
        {!asking && runReason}
        {asking && (
          <div
            role="group"
            aria-label={t("caseDialog.deleteQuestion")}
            style={s.footer}
            onKeyDown={(e) => {
              // Escape answers the question only; `useDialogFocus` skips a prevented Escape.
              if (e.key === "Escape") {
                e.preventDefault();
                setAsking(false);
              }
            }}
          >
            <div>{t("caseDialog.deleteQuestion")}</div>
            <div style={s.buttons}>
              <Button kind="ghost" autoFocus disabled={remove.isPending} onClick={() => setAsking(false)}>
                {t("common.cancel")}
              </Button>
              <PendingButton kind="danger" pending={remove.isPending} onClick={doDelete}>
                {remove.isPending ? t("common.deleting") : t("caseDialog.deleteConfirm")}
              </PendingButton>
            </div>
          </div>
        )}
        {!asking && (
          <div style={s.buttons}>
            <Button
              kind="danger"
              icon="Trash"
              data-role="delete"
              disabled={busy}
              onClick={() => {
                setActionError(null);
                setAsking(true);
              }}
            >
              {t("common.delete")}
            </Button>
            <span style={{ flex: 1 }} />
            {data.state === "draft" && (
              <PendingButton
                kind="secondary"
                pending={confirm.isPending}
                disabled={update.isPending || remove.isPending}
                onClick={doConfirm}
              >
                {confirm.isPending ? t("common.confirming") : t("common.confirm")}
              </PendingButton>
            )}
            {runButton}
            <Button kind="primary" icon="Edit" data-focus-fallback disabled={busy} onClick={() => startEdit(data)}>
              {t("common.edit")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <DialogPortal>
        <Modal
          width={1040}
          title={data ? t("caseDialog.title", { name: data.name }) : t("caseDialog.titleShort")}
          subtitle={agentName ? t("caseDialog.subtitle", { name: agentName }) : t("caseDialog.subtitleNoAgent")}
          onClose={() => guard.run(onClose)}
          footer={footer}
        >
          <div style={s.body} data-unsaved={hasUnsavedEdits || undefined}>
            {!data && query.isError && (
              <div style={s.field}>
                <ErrorLine error={query.error} />
                <div>
                  <Button kind="secondary" icon="RefreshCw" onClick={() => void query.refetch()}>
                    {t("common.retry")}
                  </Button>
                </div>
              </div>
            )}
            {!data && !query.isError && (
              <div role="status" style={s.muted}>
                {t("common.loading")}
              </div>
            )}
            {data && (
              <>
                <div style={s.chips}>
                  <span style={s.chip}>{t(evalMessageKey("kinds", data.kind))}</span>
                  <span style={s.chip}>{t(`states.${data.state}`)}</span>
                </div>
                {data.state === "draft" && <div style={s.note}>{t("caseDialog.draftNote")}</div>}
                {draft ? (
                  <CaseForm
                    mode="edit"
                    value={draft}
                    onChange={setDraft}
                    disabled={update.isPending}
                    expectationError={shown?.expectation ?? null}
                    diffErrorKey={shown?.diffKey ?? null}
                    focusSignal={failSignal}
                    rightFooter={latestStrip}
                  />
                ) : (
                  <div style={s.columns}>
                    <div style={s.column}>
                      <div style={s.field}>
                        <h3 style={s.heading}>{t("caseDialog.nameLabel")}</h3>
                        <div style={s.prBody}>{data.name}</div>
                      </div>
                      {data.note && (
                        <div style={s.field}>
                          <h3 style={s.heading}>{t("caseDialog.noteLabel")}</h3>
                          <div style={s.prBody}>{data.note}</div>
                        </div>
                      )}
                      <InputTabs
                        diff={<FrozenDiff diff={data.diff} expectations={data.expectations} />}
                        meta={
                          <section style={s.field}>
                            {data.pr.title.trim() !== "" ? (
                              <div>
                                {data.pr.number != null
                                  ? t("caseDialog.prLabel", {
                                      number: data.pr.number,
                                      title: data.pr.title,
                                    })
                                  : t("caseDialog.prNoNumber", {
                                      title: data.pr.title,
                                    })}
                              </div>
                            ) : (
                              <div style={data.pr.number != null ? undefined : s.muted}>
                                {data.pr.number != null
                                  ? t("caseDialog.prNumberOnly", {
                                      number: data.pr.number,
                                    })
                                  : t("caseDialog.prNone")}
                              </div>
                            )}
                            {data.pr.author && (
                              <div style={s.muted}>
                                {t("caseDialog.authorLabel", {
                                  author: data.pr.author,
                                })}
                              </div>
                            )}
                            {data.pr.body && <div style={s.prBody}>{data.pr.body}</div>}
                            {data.provenance ? (
                              <div style={s.muted}>
                                {t("caseDialog.provenanceLabel", {
                                  decision: data.provenance.decision,
                                  repo: data.provenance.repo,
                                })}
                              </div>
                            ) : (
                              <div style={s.muted}>{t("caseDialog.manualNote")}</div>
                            )}
                          </section>
                        }
                      />
                    </div>
                    <div style={s.column}>
                      <section style={s.field}>
                        <h3 style={s.heading}>{t("caseDialog.expectationsHeading")}</h3>
                        <ExpectationFields value={data.expectations} readOnly />
                      </section>
                      {latestStrip}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </Modal>
      </DialogPortal>
      {guard.dialog}
    </>
  );
}
