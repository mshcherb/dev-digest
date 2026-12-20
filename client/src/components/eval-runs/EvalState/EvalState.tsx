/* EvalState — the three non-data states of an eval screen (AC-74): loading, empty with the next
   step, error with Retry. The text is ours (messages), never the server's. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { s } from "./styles";

export type EvalStateProps =
  | { kind: "loading"; message?: string }
  | { kind: "empty"; message: string; next: string }
  | { kind: "error"; message: string; onRetry: () => void };

export function EvalState(props: EvalStateProps) {
  const t = useTranslations("eval");
  if (props.kind === "loading") {
    return (
      <div role="status" style={s.box}>
        <span style={s.message}>{props.message ?? t("common.loading")}</span>
      </div>
    );
  }
  if (props.kind === "empty") {
    return (
      <div style={s.box}>
        <span style={s.message}>{props.message}</span>
        <span style={s.next}>{props.next}</span>
      </div>
    );
  }
  return (
    <div role="alert" style={s.box}>
      <span style={s.error}>{props.message}</span>
      <Button kind="secondary" icon="RefreshCw" onClick={props.onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
