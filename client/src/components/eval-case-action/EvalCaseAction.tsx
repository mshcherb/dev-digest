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
  finding: Pick<FindingRecord, "id" | "accepted_at" | "dismissed_at">;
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
    if (existing && focusLink.current && !previewing) {
      focusLink.current = false;
      linkRef.current?.focus();
    }
  }, [existing, previewing]);

  // The preview is rendered next to whatever the action row shows, so a refetch of the cases (the
  // case now exists, the list reloads, the decision changes) never unmounts it: only its own
  // close, or a saved case, does (AC-16).
  const preview = previewing ? (
    <CasePreviewDialog
      findingId={finding.id}
      onClose={() => {
        // The "Turn into" button may be gone by now (a 409 showed the case): the link takes the focus.
        if (existing) focusLink.current = true;
        setPreviewing(false);
      }}
      onCreated={() => {
        focusLink.current = true;
      }}
    />
  ) : null;

  // A case that exists stays reachable, whatever the finding's decision is now.
  if (existing) {
    return (
      <>
        <Link
          ref={linkRef}
          href={`/agents/${existing.agent_id}?tab=evals&case=${existing.case_id}`}
          style={s.link}
        >
          <Icon.ArrowRight size={13} />
          {t("card.viewCase")}
        </Link>
        {preview}
      </>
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
      <>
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
        {preview}
      </>
    );
  }

  return (
    <>
      <Button kind="secondary" size="sm" icon="Plus" onClick={() => setPreviewing(true)}>
        {t("card.turnInto")}
      </Button>
      {preview}
    </>
  );
}
