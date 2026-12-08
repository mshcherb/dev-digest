/* AC-20: every string of the brief block comes from the `brief` message namespace. The
   components render with a stub message set (each value replaced by ⟦key⟧); whatever English
   is left in the page must be data (the brief's own text, paths, numbers). */
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../messages/en/brief.json";
import { ApiError } from "@/lib/api";
import { BRIEF } from "@/test/brief-fixture";
import { BriefBanner } from "./_components/BriefBanner";
import { BriefStatus } from "./_components/BriefStatus";
import { GenerationNotice } from "./_components/GenerationNotice";
import { MissingDataNotice } from "./_components/MissingDataNotice";
import { ReviewFocusCard } from "./_components/ReviewFocusCard";
import { RiskAreas } from "./_components/RiskAreas";

afterEach(cleanup);

type Tree = { [key: string]: string | Tree };

/** Every leaf becomes ⟦dotted.path⟧. */
function stub(tree: Tree, prefix = ""): Tree {
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return [key, typeof value === "string" ? `⟦${path}⟧` : stub(value, path)];
    }),
  );
}

/** Text a person reads: text nodes plus accessible names and titles. */
function visibleStrings(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n.textContent ?? "");
  root.querySelectorAll("[aria-label],[title]").forEach((el) => {
    out.push(el.getAttribute("aria-label") ?? "", el.getAttribute("title") ?? "");
  });
  return out;
}

describe("brief block messages", () => {
  it("AC-20: no literal English with stub messages", () => {
    const DATA = [
      "SUMMARY-DATA",
      "docs/spec.md",
      "openrouter",
      "server text",
      ...BRIEF.risks.risks.flatMap((r) => [r.title, ...r.file_refs]),
      ...BRIEF.review_focus.flatMap((f) => [f.file, f.reason]),
    ];
    const view = render(
      <NextIntlClientProvider locale="en" messages={{ brief: stub(brief as Tree) }}>
        <BriefBanner
          brief={{ ...BRIEF, summary: "SUMMARY-DATA" }}
          stale
          facts={{ verdict: "request_changes", score: 61, findingsCount: 3, blockers: 1 }}
          pending={false}
          onRefresh={() => {}}
        />
        <RiskAreas risks={BRIEF.risks.risks} loading={false} onOpen={() => {}} />
        <RiskAreas risks={[]} loading={false} onOpen={() => {}} />
        <ReviewFocusCard items={BRIEF.review_focus} loading={false} onOpen={() => {}} />
        <ReviewFocusCard items={[]} loading onOpen={() => {}} />
        <BriefStatus phase="empty" pending={false} onGenerate={() => {}} onRetry={() => {}} />
        <BriefStatus phase="error" pending={false} errorMessage="" onGenerate={() => {}} onRetry={() => {}} />
        <MissingDataNotice
          entries={[
            { input: "blast_radius", reason: "partial:index_partial" },
            { input: "spec_document:docs/spec.md", reason: "missing" },
            { input: "section:specs", reason: "cap" },
            { input: "intent", reason: "not_available" },
          ]}
        />
        <GenerationNotice
          error={new ApiError("server text", 500, "config_error", { provider: "openrouter" })}
          pending={false}
          onRetry={() => {}}
        />
        <GenerationNotice
          error={new ApiError("x", 502, "brief_generation_failed", { cause: "invalid_answer" })}
          pending={false}
          onRetry={() => {}}
        />
      </NextIntlClientProvider>,
    );

    const strings = visibleStrings(view.container);
    expect(strings.some((s) => s.includes("⟦"))).toBe(true);
    for (const text of strings) {
      let rest = text.replace(/⟦[^⟧]*⟧/g, "");
      for (const d of DATA) rest = rest.split(d).join("");
      // Numbers, the cost line (`$0.0042 · 6.1k→0.9k`) and separators are data, words are not.
      rest = rest.replace(/\$?[\d.]+k?/g, "");
      expect(rest.match(/[A-Za-z]{2,}/g) ?? [], `literal text in "${text}"`).toEqual([]);
    }
  });
});
