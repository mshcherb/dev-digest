"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import type { ReviewRecord, RunSummary } from "@devdigest/shared";
import type { IntentState } from "@/lib/hooks/intent";
import { useGeneratePrBrief, usePrBrief } from "@/lib/hooks/brief";
import { newestReview, reviewBannerFacts } from "@/app/repos/[repoId]/pulls/[number]/review-summary";
import { BlastRadiusCard } from "./_components/BlastRadiusCard";
import { BriefBanner } from "./_components/BriefBanner";
import { BriefStatus } from "./_components/BriefStatus";
import { GenerationNotice } from "./_components/GenerationNotice";
import { IntentCard } from "./_components/IntentCard";
import { MissingDataNotice } from "./_components/MissingDataNotice";
import { ReviewFocusCard } from "./_components/ReviewFocusCard";
import { RiskAreas } from "./_components/RiskAreas";
import { navTargetOf } from "./helpers";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  /** The PR's repository: the Re-index button of the blast card needs it. */
  repoId: string | null;
  prBody: string | null | undefined;
  /** Held by the page, so the first computation does not depend on this tab. */
  intent: IntentState;
  /** The PR data's `dataUpdatedAt`: the blast radius and the brief are read once the PR is stored. */
  prUpdatedAt: number;
  repoFullName: string | null;
  headSha: string;
  /** The PR's reviews: the newest one gives the banner its verdict, counts and score. */
  reviews: readonly ReviewRecord[];
  /** The PR's agent runs: a run's own `blockers` count wins over counting findings. */
  prRuns: readonly RunSummary[] | undefined;
  /** Paths of the files in this PR's diff: a reference to any other file cannot be opened there. */
  prFilePaths: readonly string[];
  /** Open Files changed on a file (and line). */
  onOpenFile: (file: string, line: number | null) => void;
}

export function OverviewTab({
  prId,
  repoId,
  prBody,
  intent,
  prUpdatedAt,
  repoFullName,
  headSha,
  reviews,
  prRuns,
  prFilePaths,
  onOpenFile,
}: OverviewTabProps) {
  const t = useTranslations("brief");
  const stored = usePrBrief(prId, prUpdatedAt);
  const generation = useGeneratePrBrief(prId);
  const [notInDiff, setNotInDiff] = React.useState(false);

  const brief = stored.data?.brief ?? null;
  const pending = generation.isPending;
  const review = newestReview(reviews);
  const facts = reviewBannerFacts(
    review,
    review?.run_id ? prRuns?.find((r) => r.run_id === review.run_id) : null,
  );
  // Where the brief's own parts are: filled by the stored brief, or skeletons while one is made.
  const hasParts = brief != null || pending;

  const open = (path: string, line: number | null) => {
    const target = navTargetOf(path, line, prFilePaths);
    setNotInDiff(target.kind === "not_in_diff");
    if (target.kind === "diff") onOpenFile(target.file, target.line);
  };

  const phase = brief
    ? null
    : stored.data
      ? "empty"
      : stored.isError
        ? "error"
        : "loading";

  return (
    <>
      <section aria-label={t("section.title")} style={s.brief}>
        <SectionLabel icon="Sparkles">{t("section.title")}</SectionLabel>
        {brief ? (
          <BriefBanner
            brief={brief}
            stale={stored.data?.stale ?? false}
            facts={facts}
            pending={pending}
            onRefresh={generation.generate}
          />
        ) : (
          phase && (
            <BriefStatus
              phase={phase}
              pending={pending}
              errorMessage={stored.error?.message}
              onGenerate={generation.generate}
              onRetry={() => void stored.refetch()}
            />
          )
        )}
        <GenerationNotice error={generation.error} pending={pending} onRetry={generation.generate} />
        {brief && !pending && <MissingDataNotice entries={brief.meta.missing_inputs} />}
        {notInDiff && (
          <div role="status" style={s.notInDiff}>
            {t("section.notInDiff")}
          </div>
        )}
      </section>
      <div style={s.cards}>
        <IntentCard
          prId={prId}
          state={intent}
          riskAreas={
            hasParts && (
              <RiskAreas risks={brief?.risks.risks ?? []} loading={pending} onOpen={open} />
            )
          }
        />
        <BlastRadiusCard
          prId={prId}
          repoId={repoId}
          prUpdatedAt={prUpdatedAt}
          repoFullName={repoFullName}
          headSha={headSha}
        />
      </div>
      {hasParts && (
        <ReviewFocusCard items={brief?.review_focus ?? []} loading={pending} onOpen={open} />
      )}
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
