/* EvalCaseAction — the eval-case action in the action row of a finding card.
   Offers "Turn into eval case" for a decided finding, "View eval case" once a case exists, and a
   visible reason when neither is possible. The cases of the PR come from one shared query. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { CasePreviewDialog } from "@/components/eval-case";
import { usePrEvalCases } from "@/lib/hooks/evals";
import { s } from "./styles";

export function EvalCaseAction({
  finding,
  agentExists,
  prId,
}: {
  finding: FindingRecord;
  /** False when the review has no agent any more (`review.agent_name` empty). */
  agentExists: boolean;
  prId: string | null;
}) {
  const t = useTranslations("eval");
  const cases = usePrEvalCases(prId);
  const [previewing, setPreviewing] = React.useState(false);
  const linkRef = React.useRef<HTMLAnchorElement>(null);
  // After a save the button is replaced by the link; the link takes the focus the button had.
  const focusLink = React.useRef(false);

  const existing = cases.data?.cases.find((c) => c.finding_id === finding.id);
  const decided = !!finding.accepted_at || !!finding.dismissed_at;

  React.useEffect(() => {
    if (existing && focusLink.current) {
      focusLink.current = false;
      linkRef.current?.focus();
    }
  }, [existing]);

  // A case that exists stays reachable, whatever the finding's decision is now.
  if (existing) {
    return (
      <Link
        ref={linkRef}
        href={`/agents/${existing.agent_id}?tab=evals&case=${existing.case_id}`}
        style={s.link}
      >
        <Icon.ArrowRight size={13} />
        {t("card.viewCase")}
      </Link>
    );
  }

  const blocked = !decided
    ? t("card.needsDecision")
    : !agentExists
      ? t("card.noAgent")
      : cases.isError
        ? t("card.casesError")
        : cases.isPending
          ? t("card.casesLoading")
          : null;

  if (blocked) {
    return (
      <span style={s.wrap}>
        <Button kind="ghost" size="sm" icon="Plus" disabled>
          {t("card.turnInto")}
        </Button>
        <span style={s.reason}>{blocked}</span>
        {decided && agentExists && cases.isError && (
          <Button kind="ghost" size="sm" onClick={() => void cases.refetch()}>
            {t("common.retry")}
          </Button>
        )}
      </span>
    );
  }

  return (
    <>
      <Button kind="ghost" size="sm" icon="Plus" onClick={() => setPreviewing(true)}>
        {t("card.turnInto")}
      </Button>
      {previewing && (
        <CasePreviewDialog
          findingId={finding.id}
          onClose={() => setPreviewing(false)}
          onCreated={() => {
            focusLink.current = true;
          }}
        />
      )}
    </>
  );
}
