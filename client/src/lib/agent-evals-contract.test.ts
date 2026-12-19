import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AgentEvalRunSummary, AgentEvalCaseFromFinding } from "@/vendor/shared/contracts/agent-evals";

describe("client copy of the agent eval contract", () => {
  it("AC-76: the client copy is byte-identical to the server copy", () => {
    // The client lane must see a one-sided change; paths are outside src/, so relative is allowed.
    const server = readFileSync(
      resolve(__dirname, "../../../server/src/vendor/shared/contracts/agent-evals.ts"),
    );
    const client = readFileSync(resolve(__dirname, "../vendor/shared/contracts/agent-evals.ts"));
    expect(client.equals(server)).toBe(true);
  });

  it("AC-76: the client barrel exports the contract", () => {
    const barrel = readFileSync(resolve(__dirname, "../vendor/shared/index.ts"), "utf8");
    expect(barrel).toContain("export * from './contracts/agent-evals.js';");
  });

  it("AC-76: the client copy parses and limits like the server copy", () => {
    expect(
      AgentEvalCaseFromFinding.safeParse({
        name: "n",
        expectations: [{ file: "a.ts", start_line: null, end_line: null, severity: null, category: null, title: null }],
      }).success,
    ).toBe(true);
    expect(AgentEvalCaseFromFinding.safeParse({ name: "", expectations: [] }).success).toBe(false);
    expect(AgentEvalRunSummary.safeParse({}).success).toBe(false);
  });
});
