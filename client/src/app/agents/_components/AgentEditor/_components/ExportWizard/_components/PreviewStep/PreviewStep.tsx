"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, ErrorState } from "@devdigest/ui";
import type { CiFile } from "@devdigest/shared";
import { MEMORY_FILE_PATH } from "../../constants";
import { formatBytes, isWorkflowFile, type RunnerFile } from "../../helpers";
import { s } from "../../styles";

export interface PreviewStepProps {
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  files: CiFile[] | null;
  runnerFiles: RunnerFile[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
  /** Current (possibly edited) text of the workflow. */
  workflow: string | null;
  onEditWorkflow: (text: string) => void;
  /** Rules the edited workflow breaks (AC-17). */
  ruleErrors: string[];
}

/** Step 2: the file tree; the workflow is editable, everything else is read-only. */
export function PreviewStep(p: PreviewStepProps) {
  const t = useTranslations("ci.exportWizard.preview");

  if (p.error) {
    return (
      <ErrorState
        title={t("errorTitle")}
        body={p.error instanceof Error ? p.error.message : undefined}
        onRetry={p.onRetry}
      />
    );
  }
  if (p.loading || !p.files) return <div style={s.muted}>{t("generating")}</div>;

  const selected = p.files.find((f) => f.path === p.selectedPath) ?? null;
  return (
    <div style={s.col}>
      <div style={s.sectionLabel}>{t("filesToCreate")}</div>
      <div style={s.previewGrid}>
        <div style={s.tree} role="list">
          {p.files.map((f) => (
            <div key={f.path} role="listitem">
              <button
                type="button"
                aria-current={f.path === p.selectedPath ? "true" : undefined}
                onClick={() => p.onSelect(f.path)}
                style={{ ...s.treeItem, ...(f.path === p.selectedPath ? s.treeItemOn : null), width: "100%" }}
              >
                <span className="mono">{f.path}</span>
                {isWorkflowFile(f.path) && <Badge>{t("editable")}</Badge>}
              </button>
              {f.path === MEMORY_FILE_PATH && <div style={{ ...s.muted, padding: "0 8px" }}>{t("memoryNote")}</div>}
            </div>
          ))}
          {p.runnerFiles.map((f) => (
            <div key={f.path} role="listitem" style={{ ...s.treeItem, cursor: "default" }}>
              <span className="mono">{f.path}</span>
              <span style={s.muted}>
                {formatBytes(f.size_bytes)} · {t("runnerReadOnly")}
              </span>
            </div>
          ))}
        </div>
        <div style={s.col}>
          {selected && isWorkflowFile(selected.path) ? (
            <>
              <textarea
                aria-label={t("workflowEditor")}
                aria-invalid={p.ruleErrors.length > 0 || undefined}
                className="mono"
                style={s.editor}
                value={p.workflow ?? selected.contents}
                onChange={(e) => p.onEditWorkflow(e.target.value)}
                spellCheck={false}
              />
              {p.ruleErrors.length > 0 && (
                <div role="alert">
                  <div style={{ ...s.muted, fontWeight: 600 }}>{t("rulesTitle")}</div>
                  <ul style={s.rules}>
                    {p.ruleErrors.map((r, i) => (
                      <li key={`${i}-${r}`}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : selected ? (
            <pre className="mono" style={s.pre} aria-label={t("fileContents")}>
              {selected.contents || t("emptyFile")}
            </pre>
          ) : null}
        </div>
      </div>
    </div>
  );
}
