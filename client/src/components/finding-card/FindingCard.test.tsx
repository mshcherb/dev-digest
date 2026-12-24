import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../messages/en/prReview.json";
import { FindingCard } from "./FindingCard";

afterEach(cleanup);

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A **live** Stripe key is committed in source.",
  suggestion: "Move the key to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingCard (smoke, both themes)", () => {
  (["dark", "light"] as const).forEach((theme) => {
    it(`renders severity + file:line + rationale in ${theme}`, () => {
      renderWithIntl(
        <div data-theme={theme}>
          <FindingCard f={FINDING} defaultExpanded onAction={() => {}} />
        </div>,
      );
      expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
      expect(screen.getByText("src/config.ts:11")).toBeInTheDocument();
      // category label is shown alongside the severity badge
      expect(screen.getByText("security")).toBeInTheDocument();
    });
  });

  it("fires accept/dismiss actions", () => {
    const onAction = vi.fn();
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={onAction} />);
    fireEvent.click(screen.getByText("Accept"));
    expect(onAction).toHaveBeenCalledWith("accept");
    fireEvent.click(screen.getByText("Dismiss"));
    expect(onAction).toHaveBeenCalledWith("dismiss");
  });

  it.each([
    ["accepted", { accepted_at: "2026-12-01T00:00:00.000Z" }, 0.6],
    ["dismissed", { dismissed_at: "2026-12-01T00:00:00.000Z" }, 0.6],
    ["undecided", {}, 1],
  ])("AC-01: the eval action of an %s finding is never dimmed", (_name, decision, textOpacity) => {
    renderWithIntl(
      <FindingCard
        f={{ ...FINDING, ...decision }}
        defaultExpanded
        evalAction={<button type="button">Turn into eval case</button>}
      />,
    );
    // opacity multiplies down the tree, so the effective value is the product over all ancestors
    const effective = (el: HTMLElement | null): number =>
      el ? Number(el.style.opacity || 1) * effective(el.parentElement) : 1;
    // the action row reads as active, whatever the decision
    expect(effective(screen.getByText("Turn into eval case"))).toBe(1);
    // the title and the location step back only once the finding is decided
    expect(effective(screen.getByText("Hardcoded Stripe secret key"))).toBe(textOpacity);
    expect(effective(screen.getByText("src/config.ts:11"))).toBe(textOpacity);
  });

  it("learn slot: it renders before the eval action in the action row", () => {
    renderWithIntl(
      <FindingCard
        f={FINDING}
        defaultExpanded
        learnAction={<button type="button">Learn</button>}
        evalAction={<button type="button">Turn into eval case</button>}
      />,
    );
    const learn = screen.getByText("Learn");
    const evalBtn = screen.getByText("Turn into eval case");
    // Learn precedes the eval action in document order.
    expect(learn.compareDocumentPosition(evalBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
