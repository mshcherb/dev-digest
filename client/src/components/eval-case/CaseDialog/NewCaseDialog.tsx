/* NewCaseDialog — the Case Editor in create mode: a case written by hand (AC-81). Name, kind, PR
   title and body, the diff with a live preview, and expectations. A rejection stays on screen next
   to the field it names and every edit is kept (AC-82, AC-83); the saved case is handed to
   `onCreated`, which opens it. `hasUnsavedEdits` is true while the form differs from the empty form. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { AgentEvalCase } from "@devdigest/shared";
import { useCreateManualEvalCase } from "@/lib/hooks/evals";
import { expectationError } from "@/lib/eval-format";
import { DialogPortal, ErrorLine, PendingButton } from "../dialog";
import { useDiscardGuard } from "../DiscardGuard";
import { CaseForm, createBody, diffErrorKey, emptyCaseForm, hasUnsavedEdits as differs } from "../CaseForm";
import { s } from "../styles";

export function NewCaseDialog({
  agentId,
  onClose,
  onCreated,
}: {
  agentId: string;
  /** Close button, Escape and Cancel. Not called after a successful create. */
  onClose: () => void;
  /** The case was saved; the caller opens it. */
  onCreated: (saved: AgentEvalCase) => void;
}) {
  const t = useTranslations("eval");
  const create = useCreateManualEvalCase(agentId);
  const [value, setValue] = React.useState(emptyCaseForm);
  const [error, setError] = React.useState<unknown>(null);
  const empty = React.useRef(emptyCaseForm()).current;
  const hasUnsavedEdits = differs(empty, value);
  // Edits that are being sent are not unsaved; if the save fails after the dialog closed, a toast says so.
  const guard = useDiscardGuard(hasUnsavedEdits && !create.isPending);

  const rejected = error ? expectationError(error) : null;
  const diffKey = error ? diffErrorKey(error) : null;
  const canSave = value.name.trim() !== "" && value.diff.trim() !== "";

  const submit = () => {
    if (!canSave || create.isPending) return;
    setError(null);
    create.mutate(createBody(value), { onSuccess: (saved) => onCreated(saved), onError: setError });
  };

  return (
    <>
    <DialogPortal>
      <Modal
        width={760}
        title={t("caseForm.newTitle")}
        onClose={() => guard.run(onClose)}
        footer={
          <div style={s.footer}>
            {error != null && !rejected && !diffKey && <ErrorLine error={error} />}
            <div style={s.buttons}>
              <Button kind="ghost" disabled={create.isPending} onClick={() => guard.run(onClose)}>
                {t("common.cancel")}
              </Button>
              <PendingButton kind="primary" pending={create.isPending} disabled={!canSave} onClick={submit}>
                {create.isPending ? t("caseForm.creating") : t("caseForm.create")}
              </PendingButton>
            </div>
          </div>
        }
      >
        <div style={s.body} data-unsaved={hasUnsavedEdits || undefined}>
          <CaseForm
            mode="create"
            value={value}
            onChange={setValue}
            disabled={create.isPending}
            expectationError={rejected}
            diffErrorKey={diffKey}
          />
        </div>
      </Modal>
    </DialogPortal>
    {guard.dialog}
    </>
  );
}
