/* Focus of the eval dialogs under React StrictMode (`next dev`), where effects run, clean up and run again. */
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { mockApi } from "@/test/render";
import evalMessages from "../../../messages/en/eval.json";
import { DialogPortal } from "./dialog";
import { DiscardChangesDialog } from "./DiscardGuard";
import { PromoteConfirm } from "@/components/eval-compare/PromoteConfirm";
import { runSummary } from "@/test/eval-run-fixture";

afterEach(() => {
  cleanup();
  document.body.querySelectorAll(":scope > button").forEach((b) => b.remove());
  vi.unstubAllGlobals();
});

// The dialog opens from a focused button, as in the app: the replayed cleanup hands the focus back to it.
const strict = (ui: React.ReactElement) => {
  const opener = document.createElement("button");
  opener.textContent = "Opener";
  document.body.appendChild(opener);
  opener.focus();
  // StrictMode outermost, as in the app. (`renderWithProviders` adds a ToastProvider, which defers the
  // mount of its children so that the replay does not happen; it is not used here.)
  const view = render(
    <React.StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
          {ui}
        </NextIntlClientProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  );
  return { ...view, opener };
};

describe("DialogPortal focus under StrictMode", () => {
  it("AC-93: 'Discard changes?' puts the focus on 'Keep editing' also when effects run twice", () => {
    // Without the fix the replay moves the focus to the dialog, and Enter does nothing.
    const onKeep = vi.fn();
    strict(<DiscardChangesDialog onKeep={onKeep} onDiscard={() => undefined} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep editing" }));
  });

  it("AC-93: the Promote question puts the focus on Cancel also when effects run twice", () => {
    mockApi({});
    strict(
      <PromoteConfirm
        run={runSummary({ id: "old1", agent_version: 6 })}
        which="old"
        promote={{ available: true, reason: null, agent_version: 7, skills_not_restored: [] }}
        onClose={() => undefined}
        onPromoted={() => undefined}
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("AC-93: a dialog without an autoFocus control keeps its normal first focus under StrictMode", () => {
    // The first control of the body, as without StrictMode; nothing else changes.
    strict(
      <DialogPortal>
        <Modal title="Plain" onClose={() => undefined}>
          <button>First</button>
          <button>Second</button>
        </Modal>
      </DialogPortal>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First" }));
  });

  it("AC-93: with no focusable body control the focus is on the dialog, and closing returns it to the opener", () => {
    // Same as without StrictMode.
    const { unmount, opener } = strict(
      <DialogPortal>
        <Modal title="Empty" onClose={() => undefined} footer={<Button>Ok</Button>}>
          <p>text</p>
        </Modal>
      </DialogPortal>,
    );
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    unmount();
    expect(document.activeElement).toBe(opener);
  });
});
