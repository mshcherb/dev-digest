import { describe, it, expect } from "vitest";
import type { Agent } from "@devdigest/shared";
import { pickAgentId, toTabKey } from "./helpers";

const list = (...ids: string[]) => ids.map((id) => ({ id }) as Agent);

describe("toTabKey", () => {
  it("keeps a known tab and falls back to Config", () => {
    expect(toTabKey("skills")).toBe("skills");
    expect(toTabKey("evals")).toBe("evals");
    expect(toTabKey("stats")).toBe("config");
    expect(toTabKey(null)).toBe("config");
  });
});

describe("toTabKey, CI deep link", () => {
  it("AC-64: ?tab=ci opens the CI tab", () => {
    expect(toTabKey("ci")).toBe("ci");
  });
});

describe("pickAgentId", () => {
  it("keeps the held agent wherever it moves, and takes the first once it is gone", () => {
    expect(pickAgentId(list("b", "a"), "a")).toBe("a");
    expect(pickAgentId(list("b", "c"), "a")).toBe("b");
    expect(pickAgentId(list("a"), undefined)).toBe("a");
    expect(pickAgentId([], "a")).toBeUndefined();
    expect(pickAgentId(undefined, undefined)).toBeUndefined();
  });
});
