import { Suspense } from "react";
import { CiRunsView } from "./_components/CiRunsView";

/* Route: /ci-runs — CI runs ingested from GitHub Actions. Suspense: the view reads the search params. */
export default function CiRunsPage() {
  return (
    <Suspense>
      <CiRunsView />
    </Suspense>
  );
}
