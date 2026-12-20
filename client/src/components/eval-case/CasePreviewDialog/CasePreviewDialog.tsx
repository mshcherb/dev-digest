/* CasePreviewDialog — what a finding would become as an eval case, editable before saving.
   Nothing is stored until "Create case". The dialog is portalled to <body> (see DialogPortal). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { AgentEvalCase, AgentEvalExpectation } from "@devdigest/shared";
import { useCreateEvalCase, useEvalCasePreview } from "@/lib/hooks/evals";
import { evalMessageKey, existingCaseId } from "@/lib/eval-format";
import { DialogPortal, ErrorLine, PendingButton } from "../dialog";
import { useDiscardGuard } from "../DiscardGuard";
import { emptyFileIndex, ExpectationInputError, sameExpectations, shownRejection } from "../CaseForm";
import { EVAL_NAME_MAX } from "../helpers";
import { ExpectationFields } from "../ExpectationFields";
import { FrozenDiff } from "../FrozenDiff";
import { InputTabs } from "../InputTabs";
import { s } from "../styles";

interface Edits {
  name: string;
  expectations: AgentEvalExpectation[];
}

export function CasePreviewDialog({
  findingId,
  onClose,
  onCreated,
}: {
  findingId: string;
  /** Close button, Escape, Cancel, and after a successful save (after `onCreated`). */
  onClose: () => void;
  /** The saved case; fires before `onClose`. */
  onCreated?: (created: AgentEvalCase) => void;
}) {
  const t = useTranslations("eval");
  const preview = useEvalCasePreview(findingId);
  const create = useCreateEvalCase(findingId);
  // Null until the user edits. A refetch (window focus) replaces what was not touched, never an edit.
  const [edits, setEdits] = React.useState<Edits | null>(null);
  const data = preview.data;
  const current: Edits | null = edits ?? (data ? { name: data.name, expectations: [data.expectation] } : null);

  // The user changed the name or an expectation; edits that are being sent are not unsaved.
  const hasUnsavedEdits =
    edits != null &&
    data != null &&
    (edits.name !== data.name || !sameExpectations(edits.expectations, [data.expectation]));
  const guard = useDiscardGuard(hasUnsavedEdits && !create.isPending);

  // The last failed save and the expectations as they were sent; the signal moves the focus to the error.
  const [fail, setFail] = React.useState<{ error: unknown; at: AgentEvalExpectation[] } | null>(null);
  const [failSignal, setFailSignal] = React.useState(0);

  const trimmed = current?.name.trim() ?? "";
  const canSave = current != null && trimmed !== "";
  const save = () => {
    if (!current || !canSave || create.isPending) return;
    const reject = (error: unknown) => {
      setFail({ error, at: current.expectations });
      setFailSignal((n) => n + 1);
    };
    const empty = emptyFileIndex(current.expectations);
    if (empty != null) {
      // Checked here: the server would only answer "some values are not valid".
      reject(new ExpectationInputError(empty));
      return;
    }
    setFail(null);
    create.mutate(
      { name: trimmed, expectations: current.expectations },
      {
        onSuccess: (created) => {
          onCreated?.(created);
          onClose();
        },
        onError: reject,
      },
    );
  };

  const saveError = fail?.error ?? null;
  const shown =
    fail && current
      ? shownRejection(fail.error, { expectations: fail.at }, { expectations: current.expectations })
      : null;
  const existing = saveError ? existingCaseId(saveError) : null;

  return (
    <>
      <DialogPortal>
        <Modal
          width={1040}
          title={t("preview.title")}
          subtitle={data ? t("preview.agent", { name: data.agent.name }) : undefined}
          onClose={() => guard.run(onClose)}
          footer={
            <div style={s.footer}>
              {shown?.other != null && <ErrorLine error={shown.other} focusSignal={failSignal} />}
              {existing && data && (
                <Link href={`/agents/${data.agent.id}?tab=evals&case=${existing}`} style={s.link}>
                  {t("preview.openExisting")}
                </Link>
              )}
              <div style={s.buttons}>
                <Button kind="ghost" onClick={() => guard.run(onClose)}>
                  {t("common.cancel")}
                </Button>
                <PendingButton kind="primary" disabled={!canSave} pending={create.isPending} onClick={save}>
                  {create.isPending ? t("preview.creating") : t("preview.create")}
                </PendingButton>
              </div>
            </div>
          }
        >
          <div style={s.body} data-unsaved={hasUnsavedEdits || undefined}>
            {!data && preview.isError && (
              <div style={s.field}>
                <ErrorLine error={preview.error} />
                <div>
                  <Button kind="secondary" icon="RefreshCw" onClick={() => void preview.refetch()}>
                    {t("common.retry")}
                  </Button>
                </div>
              </div>
            )}
            {!data && !preview.isError && (
              <div role="status" style={s.muted}>
                {t("common.loading")}
              </div>
            )}
            {data && current && (
              <>
                {data.warnings.length > 0 && (
                  <div role="status" style={s.warning}>
                    {data.warnings.map((w) => (
                      <div key={w}>{t(evalMessageKey("previewWarnings", w))}</div>
                    ))}
                    <div>{t("preview.checkExcerpt")}</div>
                  </div>
                )}
                <div style={s.columns}>
                  <div style={s.column}>
                    <div style={s.field}>
                      <label htmlFor="eval-preview-name" style={s.label}>
                        {t("preview.nameLabel")}
                      </label>
                      <input
                        id="eval-preview-name"
                        autoFocus
                        style={s.input}
                        value={current.name}
                        maxLength={EVAL_NAME_MAX}
                        disabled={create.isPending}
                        onChange={(e) => setEdits({ ...current, name: e.target.value })}
                      />
                    </div>
                    <div style={s.chips}>
                      <span style={s.chip}>
                        {t("preview.kindLabel")}: {t(evalMessageKey("kinds", data.kind))}
                      </span>
                      <span style={s.chip}>
                        {t("preview.stateLabel")}: {t(`states.${data.state}`)}
                      </span>
                    </div>
                    <div style={s.note}>
                      {data.state === "draft" ? t("preview.draftNote") : t("preview.confirmedNote")}
                    </div>
                    <InputTabs
                      diff={<FrozenDiff diff={data.diff} expectations={current.expectations} />}
                      meta={
                        <div style={s.field}>
                          <div>{data.pr.title}</div>
                          {data.pr.author && (
                            <div style={s.muted}>{t("caseDialog.authorLabel", { author: data.pr.author })}</div>
                          )}
                        </div>
                      }
                    />
                  </div>
                  <div style={s.column}>
                    <section style={s.field}>
                      <h3 style={s.heading}>{t("preview.expectationsHeading")}</h3>
                      <ExpectationFields
                        value={current.expectations}
                        onChange={(next) => setEdits({ ...current, expectations: next })}
                        error={shown?.expectation ?? null}
                        focusSignal={failSignal}
                        disabled={create.isPending}
                        fixedCount
                      />
                    </section>
                  </div>
                </div>
              </>
            )}
          </div>
        </Modal>
      </DialogPortal>
      {guard.dialog}
    </>
  );
}
