/* StartRunDialog — "Run all evals" asks first (AC-70): how many cases go to which model, and the
   cost warning. The request is sent only by "Start run". A missing key links to Settings (AC-51).
   Rendered through DialogPortal, so a row or a card that opens it does not receive its events. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { DialogPortal, PendingButton } from "@/components/eval-case";
import { useStartEvalRun } from "@/lib/hooks/evals";
import { evalErrorKey, evalErrorValues, missingKeyProvider, runningRunId } from "@/lib/eval-format";
import { s } from "./styles";

export interface StartRunDialogProps {
  agentId: string;
  /** Confirmed cases the run will send. */
  caseCount: number;
  provider: string;
  model: string;
  /** Close button, Escape, Cancel, and after a successful start (after `onStarted`). */
  onClose: () => void;
  /** The id of the run that was started; fires before `onClose`. */
  onStarted?: (runId: string) => void;
}

export function StartRunDialog({ agentId, caseCount, provider, model, onClose, onStarted }: StartRunDialogProps) {
  const t = useTranslations("eval");
  const start = useStartEvalRun(agentId);
  const error = start.error;
  const keyProvider = missingKeyProvider(error);
  const blockingRun = runningRunId(error);

  const submit = () => {
    if (start.isPending) return;
    start.mutate(undefined, {
      onSuccess: (started) => {
        onStarted?.(started.run_id);
        onClose();
      },
    });
  };

  return (
    <DialogPortal>
      <Modal
        width={520}
        title={t("runs.start.title")}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            {error != null && (
              <div role="alert" style={s.error}>
                <span>{t(evalErrorKey(error), evalErrorValues(error))}</span>
                {keyProvider && (
                  <Link href="/settings/api-keys" style={s.link}>
                    {t("errors.settingsLink")}
                  </Link>
                )}
                {blockingRun && (
                  <Link href={`/eval/runs/${blockingRun}`} style={s.link}>
                    {t("runs.start.openRunning")}
                  </Link>
                )}
              </div>
            )}
            <div style={s.buttons}>
              <Button kind="ghost" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <PendingButton kind="primary" pending={start.isPending} onClick={submit}>
                {start.isPending ? t("runs.start.starting") : t("runs.start.confirm")}
              </PendingButton>
            </div>
          </div>
        }
      >
        <div style={s.body}>
          <p style={s.text}>{t("runs.start.body", { count: caseCount, provider, model })}</p>
        </div>
      </Modal>
    </DialogPortal>
  );
}
