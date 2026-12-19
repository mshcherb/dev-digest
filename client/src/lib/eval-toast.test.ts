import { describe, it, expect } from "vitest";
import { ApiError } from "./api";
import { evalClosedMessage, type EvalClosedAction } from "./eval-toast";

describe("evalClosedMessage", () => {
  it("AC-93: each action names what failed, in our own words, whatever the error says", () => {
    // Fixed sentence per action; the server's text and the code never reach the toast.
    const error = new ApiError("raw provider text", 500, "internal");
    const expected: Record<EvalClosedAction, string> = {
      createFromFinding: "Could not save the eval case.",
      createManual: "Could not save the eval case.",
      update: "Could not save the eval case.",
      confirm: "Could not confirm the eval case.",
      delete: "Could not delete the eval case.",
      start: "Could not start the eval run.",
      promote: "Could not save the agent as a new version.",
    };
    for (const [action, text] of Object.entries(expected)) {
      expect(evalClosedMessage(action as EvalClosedAction)(error)).toBe(text);
    }
    expect(evalClosedMessage("start")(new Error("provider said no"))).not.toMatch(/provider/);
  });
});
