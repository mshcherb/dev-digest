import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrBrief, PrBriefResponse } from "@/vendor/shared/contracts/brief";

const fixture = () =>
  JSON.parse(
    readFileSync(resolve(__dirname, "../../../server/test/fixtures/pr-brief.json"), "utf8"),
  ) as Record<string, unknown>;

describe("client copy of the PR brief contract", () => {
  it("AC-31: the shared fixture parses", () => {
    const brief = PrBrief.parse(fixture());
    expect(brief.review_focus[1]?.line).toBeNull();
    expect(PrBriefResponse.parse({ brief: fixture(), stale: true }).stale).toBe(true);
  });

  it("AC-31: a PrBrief without intent, blast and history parses", () => {
    const { intent: _i, blast: _b, history: _h, ...rest } = fixture();
    expect(PrBrief.safeParse(rest).success).toBe(true);
  });

  it("AC-26: risks is the Risks wrapper", () => {
    expect(PrBrief.safeParse({ ...fixture(), risks: [] }).success).toBe(false);
  });
});
