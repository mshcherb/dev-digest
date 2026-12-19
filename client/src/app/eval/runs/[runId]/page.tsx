"use client";

import React from "react";
import { useParams } from "next/navigation";
import { RunDetail } from "./_components/RunDetail";

/* Route: /eval/runs/[runId] — one eval run (progress while it runs, results after). */
export default function EvalRunPage() {
  const { runId } = useParams<{ runId: string }>();
  return <RunDetail runId={runId} />;
}
