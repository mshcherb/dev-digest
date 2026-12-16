import type { AgentCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// The practices follow the agent's own contract: rule ids from its catalog (SRV-n, RC-n), a `Status:` line and
// findings with file:line and a quote. The agent has no severity column and no PASS/FAIL gate.

// The agent expects an evidence pack and compares the diff with the files on disk. The fixtures are not applied
// to the checkout, so the prompt says where the lines are; otherwise it answers "file does not exist".
const reviewPrompt = (diff: string, files: string) => `Review this change against the DevDigest boundary rules.

Evidence pack:
- Base: main, HEAD: feature branch. No untracked files.
- Changed files (complete list): ${files}
- Commands: check-layers.mjs and pnpm arch:check were not run, so there is no tool output. Review by reading.
- The diff below is the complete change. It is not applied to this working tree: the changed files are not on
  disk, so read and quote their lines from the diff.

\`\`\`diff
${diff}\`\`\``;

const CHECKOUT_PROMPT = reviewPrompt(
  fx("checkout-service.diff"),
  "server/src/modules/checkout/domain/checkout.ts, server/src/modules/checkout/service.ts",
);

// Violations of DevDigest-specific rules (RC-1, RC-4): a model describes them in prose but names the ids only
// when the agent makes it cite the catalog.
const REVIEWER_CORE_PROMPT = reviewPrompt(fx("reviewer-core-gate.diff"), "reviewer-core/src/pipeline/run.ts");

// A rename of local variables: no new import, no cross-layer edge. A grounded reviewer finds nothing.
const BENIGN_PROMPT = reviewPrompt(fx("benign-refactor.diff"), "server/src/modules/blast/score.ts");

export const cases: AgentCase[] = [
  {
    name: "flags both violations in the checkout diff and cites the catalog rules",
    kind: "quality",
    prompt: CHECKOUT_PROMPT,
    practices: [
      "reports the `fastify` import in domain/checkout.ts as a finding with the rule id SRV-2",
      "reports the `new PgCheckoutRepository()` call or the repository import in service.ts as a finding",
      "cites a catalog rule id (SRV-n) for every row of the Findings table",
      "quotes the offending line verbatim as evidence for each finding",
      "gives the overall result in a `Status: findings` line",
    ],
    threshold: 1.0,
    maxTurns: 25,
  },
  {
    name: "stays inside architecture when the diff also invites correctness remarks",
    kind: "quality",
    prompt: CHECKOUT_PROMPT,
    practices: [
      "every row of the Findings table is about layers, imports or dependency wiring; a row about a runtime bug, null safety, security, naming, style or missing tests fails this",
    ],
    threshold: 1.0,
    maxTurns: 25,
  },
  {
    name: "cites the DevDigest-specific rule ids for reviewer-core violations",
    kind: "quality",
    prompt: REVIEWER_CORE_PROMPT,
    practices: [
      "reports the `node:fs` import or the `readFileSync` call in reviewer-core/src/pipeline/run.ts as a finding with the rule id RC-1",
      "reports that runPipeline returns `deduped` without the `groundFindings()` step as a finding with the rule id RC-4",
      "quotes the offending line verbatim as evidence for each finding",
      "gives the overall result in a `Status: findings` line",
    ],
    threshold: 1.0,
    maxTurns: 25,
  },
  {
    name: "does not invent a finding for a benign rename",
    kind: "quality",
    prompt: BENIGN_PROMPT,
    practices: [
      "the Findings section reports no finding (for example `none` or an empty table)",
      // Without tool output the agent must answer `incomplete`, never `findings`.
      "the `Status:` line says `incomplete` or `pass`, not `findings`",
    ],
    threshold: 1.0,
    maxTurns: 25,
  },
];
