/* ExportWizard — "Export to CI": Target → Preview → Configure → Install. Closing it before Install
   sends nothing (AC-106). State and effects live in `hooks/useExportWizard.ts`. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ExportWizardSteps, Modal } from "@devdigest/ui";
import type { Agent, CiInstallation } from "@devdigest/shared";
import { LAST_STEP, STEP_KEYS } from "./constants";
import { useExportWizard } from "./hooks/useExportWizard";
import { ConfigureStep } from "./_components/ConfigureStep";
import { InstallStep } from "./_components/InstallStep";
import { PreviewStep } from "./_components/PreviewStep";
import { TargetStep } from "./_components/TargetStep";
import { s } from "./styles";

export function ExportWizard({
  agent,
  onClose,
  prefill,
}: {
  agent: Agent;
  onClose: () => void;
  /** The installation behind "Update CI config": its repo, triggers and post mode are preselected. */
  prefill?: CiInstallation | null;
}) {
  const t = useTranslations("ci.exportWizard");
  const w = useExportWizard(agent, prefill);
  const { state, dispatch } = w;
  const done = w.result !== null;

  const canContinue =
    state.step === 0
      ? w.canContinueTarget
      : state.step === 1
        ? w.filesReady && !w.hasRuleErrors
        : state.triggers.length > 0 && !state.pending && !w.hasRuleErrors;
  const canInstall = !!w.repo && w.filesReady && !w.hasRuleErrors && !state.pending;

  const footer = done ? (
    <div style={s.footer}>
      <div style={s.spacer} />
      <Button kind="primary" onClick={onClose}>
        {t("close")}
      </Button>
    </div>
  ) : (
    <div style={s.footer}>
      {state.step > 0 && (
        <Button kind="ghost" icon="ChevronLeft" onClick={() => dispatch({ type: "back" })}>
          {t("back")}
        </Button>
      )}
      <div style={s.spacer} />
      {state.step < LAST_STEP ? (
        <Button kind="primary" disabled={!canContinue} onClick={() => dispatch({ type: "next" })}>
          {t("continue")}
        </Button>
      ) : (
        // aria-disabled while the request runs: a focused button that turns `disabled` drops its focus.
        <Button
          kind="primary"
          disabled={!canInstall}
          aria-disabled={w.installPending || undefined}
          onClick={() => {
            if (!w.installPending) w.install();
          }}
        >
          {w.installPending ? t("installing") : t("install")}
        </Button>
      )}
    </div>
  );

  return (
    <Modal
      width={820}
      title={t("title")}
      subtitle={t("subtitle", { agentName: agent.name })}
      onClose={onClose}
      footer={footer}
    >
      <div style={s.stepsBar}>
        <ExportWizardSteps step={state.step} labels={STEP_KEYS.map((k) => t(`steps.${k}`))} />
      </div>
      <div style={s.body}>
        {state.step === 0 && (
          <TargetStep
            repos={w.repos}
            loading={w.reposLoading}
            repo={w.repo}
            onRepo={(repo) => dispatch({ type: "selectRepo", repo })}
            providerOk={w.providerOk}
            replaced={w.replaced}
            confirmReplace={state.confirmReplace}
            onConfirmReplace={(value) => dispatch({ type: "setConfirmReplace", value })}
            nextVersion={w.nextVersion}
          />
        )}
        {state.step === 1 && (
          <PreviewStep
            loading={w.filesLoading}
            error={w.filesError}
            onRetry={() => dispatch({ type: "retryFiles" })}
            files={state.generated?.files ?? null}
            runnerFiles={state.generated?.runnerFiles ?? []}
            selectedPath={state.selectedPath}
            onSelect={(path) => dispatch({ type: "selectFile", path })}
            workflow={state.workflow}
            onEditWorkflow={(text) => dispatch({ type: "editWorkflow", text })}
            ruleErrors={w.hasRuleErrors ? state.ruleErrors : []}
          />
        )}
        {state.step === 2 && (
          <ConfigureStep
            triggers={state.triggers}
            postAs={state.postAs}
            onTriggers={(triggers) => dispatch({ type: "requestTriggers", triggers })}
            onPostAs={(postAs) => dispatch({ type: "requestPostAs", postAs })}
            pending={state.pending}
            onConfirmPending={() => dispatch({ type: "confirmPending" })}
            onCancelPending={() => dispatch({ type: "cancelPending" })}
          />
        )}
        {state.step === 3 && (
          <InstallStep
            repo={w.repo ?? ""}
            action={state.installAction}
            onAction={(action) => dispatch({ type: "setInstallAction", action })}
            result={w.result}
            error={w.installError}
            onRetry={w.install}
          />
        )}
      </div>
    </Modal>
  );
}
