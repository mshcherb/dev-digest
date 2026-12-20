import { AgentEvals } from "./_components/AgentEvals";

/* Route: /eval/[agentId] — the eval page of one agent: metric tiles with their change since the
   previous run, and the run history with Compare. In Next 15 `params` is a promise. */
export default async function AgentEvalsPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  return <AgentEvals agentId={agentId} />;
}
