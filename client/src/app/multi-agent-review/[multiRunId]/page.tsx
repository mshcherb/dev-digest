/* Route: /multi-agent-review/<multiRunId> — results of one multi-agent run. */
"use client";

import { useParams } from "next/navigation";
import { ResultsView } from "../_components/ResultsView";

export default function MultiAgentResultsPage() {
  const { multiRunId } = useParams<{ multiRunId: string }>();
  return <ResultsView multiRunId={multiRunId} />;
}
