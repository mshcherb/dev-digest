import { describe, it, expect } from "vitest";
import { NAV } from "@devdigest/ui";
import shell from "../../messages/en/shell.json";

const nav = shell.nav as Record<string, string>;

describe("sidebar navigation messages", () => {
  it("every NAV key has a shell.nav message (the command palette reads it)", () => {
    // A missing key shows MISSING_MESSAGE in the command palette.
    const keys = NAV.flatMap((g) => g.items.map((i) => i.key));
    for (const key of keys) expect(nav[key], `shell.nav.${key}`).toBeTruthy();
  });

  it("AC-39: the GLOBAL group holds Multi-Agent Review, equal to its message", () => {
    const group = NAV.find((g) => g.section === "GLOBAL");
    expect(group?.items).toContainEqual(
      expect.objectContaining({ key: "multi-agent", label: "Multi-Agent Review", href: "/multi-agent-review" }),
    );
    // The sidebar renders the static label; the palette renders the message: they must agree.
    expect(nav["multi-agent"]).toBe("Multi-Agent Review");
  });
});
