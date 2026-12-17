/* CaseDialog — one saved eval case: view, edit, Confirm (a draft) and Delete (after a question).
   The dialog is portalled to <body> (see DialogPortal). A refetch never replaces an open edit:
   the draft lives in its own state from "Edit" until Save or Cancel. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { AgentEvalCase, AgentEvalExpectation } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  useConfirmEvalCase,
  useDeleteEvalCase,
  useEvalCase,
  useUpdateEvalCase,
} from "@/lib/hooks/evals";
import { evalMessageKey, expectationError } from "@/lib/eval-format";
import { DialogPortal, ErrorLine, PendingButton } from "../dialog";
import { EVAL_NAME_MAX, EVAL_NOTE_MAX } from "../helpers";
import { ExpectationFields } from "../ExpectationFields";
import { FrozenDiff } from "../FrozenDiff";
import { s } from "../styles";

interface Draft {
  name: string;
  note: string;
  expectations: AgentEvalExpectation[];
}

const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

export function CaseDialog({
  caseId,
  onClose,
  onDeleted,
  initialEditing = false,
}: {
  caseId: string;
  /** Open straight in edit mode (the row's Edit); a deep link or a reload opens the read-only view. */
  initialEditing?: boolean;
  /** Close button, Escape, Close, and after a delete (after `onDeleted`). */
  onClose: () => void;
  /** The case was deleted; fires before `onClose`. */
  onDeleted?: () => void;
}) {
  const t = useTranslations("eval");
  const [deleted, setDeleted] = React.useState(false);
  const query = useEvalCase(deleted ? null : caseId);
  const update = useUpdateEvalCase(caseId);
  const confirm = useConfirmEvalCase();
  const remove = useDeleteEvalCase();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [asking, setAsking] = React.useState(false);
  const [actionError, setActionError] = React.useState<unknown>(null);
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
    setDraft({ name: loaded.name, note: loaded.note ?? "", expectations: loaded.expectations.map((e) => ({ ...e })) });
  }, [loaded]);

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
    setDraft({ name: c.name, note: c.note ?? "", expectations: c.expectations.map((e) => ({ ...e })) });
  };
  const saveEdit = () => {
    if (!draft || draft.name.trim() === "") return;
    setActionError(null);
    update.mutate(
      {
        name: draft.name.trim(),
        note: draft.note.trim() === "" ? null : draft.note,
        expectations: draft.expectations,
      },
      { onSuccess: () => setDraft(null), onError: setActionError },
    );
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

  const rejected = actionError ? expectationError(actionError) : null;
  const editing = draft != null;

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
        {actionError != null && !rejected && <ErrorLine error={actionError} />}
        <div style={s.buttons}>
          <Button
            kind="ghost"
            disabled={update.isPending}
            onClick={() => {
              setDraft(null);
              setActionError(null);
            }}
          >
            {t("common.cancel")}
          </Button>
          <PendingButton
            kind="primary"
            pending={update.isPending}
            disabled={draft.name.trim() === ""}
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
        {actionError != null && <ErrorLine error={actionError} />}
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
              <PendingButton kind="secondary" pending={confirm.isPending} disabled={update.isPending || remove.isPending} onClick={doConfirm}>
                {confirm.isPending ? t("common.confirming") : t("common.confirm")}
              </PendingButton>
            )}
            <Button kind="primary" icon="Edit" data-focus-fallback disabled={busy} onClick={() => startEdit(data)}>
              {t("common.edit")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <DialogPortal>
      <Modal
        width={760}
        title={data ? t("caseDialog.title", { name: data.name }) : t("caseDialog.titleShort")}
        onClose={onClose}
        footer={footer}
      >
        <div style={s.body}>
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
              {editing ? (
                <>
                  <div style={s.field}>
                    <label htmlFor="eval-case-name" style={s.label}>
                      {t("caseDialog.nameLabel")}
                    </label>
                    <input
                      id="eval-case-name"
                      autoFocus
                      style={s.input}
                      value={draft.name}
                      maxLength={EVAL_NAME_MAX}
                      disabled={update.isPending}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                  </div>
                  <div style={s.field}>
                    <label htmlFor="eval-case-note" style={s.label}>
                      {t("caseDialog.noteLabel")}
                    </label>
                    <textarea
                      id="eval-case-note"
                      rows={3}
                      style={s.textarea}
                      value={draft.note}
                      maxLength={EVAL_NOTE_MAX}
                      disabled={update.isPending}
                      onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                    />
                  </div>
                </>
              ) : (
                data.note && (
                  <div style={s.field}>
                    <h3 style={s.heading}>{t("caseDialog.noteLabel")}</h3>
                    <div style={s.prBody}>{data.note}</div>
                  </div>
                )
              )}
              <section style={s.field}>
                <h3 style={s.heading}>{t("caseDialog.prHeading")}</h3>
                <div>
                  {data.pr.number != null
                    ? t("caseDialog.prLabel", { number: data.pr.number, title: data.pr.title })
                    : t("caseDialog.prNoNumber", { title: data.pr.title })}
                </div>
                {data.pr.author && <div style={s.muted}>{t("caseDialog.authorLabel", { author: data.pr.author })}</div>}
                {data.pr.body && <div style={s.prBody}>{data.pr.body}</div>}
                {data.provenance && (
                  <div style={s.muted}>
                    {t("caseDialog.provenanceLabel", { decision: data.provenance.decision, repo: data.provenance.repo })}
                  </div>
                )}
              </section>
              <section style={s.field}>
                <h3 style={s.heading}>{t("caseDialog.expectationsHeading")}</h3>
                <ExpectationFields
                  value={draft ? draft.expectations : data.expectations}
                  onChange={draft ? (next) => setDraft({ ...draft, expectations: next }) : undefined}
                  error={rejected}
                  disabled={update.isPending}
                  readOnly={!draft}
                />
              </section>
              <section style={s.field}>
                <h3 style={s.heading}>{t("caseDialog.diffHeading")}</h3>
                <FrozenDiff diff={data.diff} expectations={draft ? draft.expectations : data.expectations} />
              </section>
            </>
          )}
        </div>
      </Modal>
    </DialogPortal>
  );
}
