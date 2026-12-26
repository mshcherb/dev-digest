/* Route: /multi-agent-review/new — Configure run. `?pr=<prId>` preselects the pull request. */
import { ConfigureRun } from "../_components/ConfigureRun";

export default async function ConfigureRunPage({
  searchParams,
}: {
  searchParams: Promise<{ pr?: string | string[] }>;
}) {
  const { pr } = await searchParams;
  return <ConfigureRun initialPrId={typeof pr === "string" && pr ? pr : null} />;
}
