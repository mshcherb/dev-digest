// Covers:
// - Drawer moves focus inside when it opens
// - Escape calls the Drawer's onClose once
// - Escape that a child already preventDefault()ed does not close the Drawer
// - With a Modal open on top of a Drawer, Escape closes only the Modal; the Drawer closes on the next Escape
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Drawer } from "./Drawer";
import { Modal } from "./Modal";

afterEach(cleanup);

const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement!, { key, ...init });

describe("Drawer", () => {
  it("moves focus inside the dialog on open and closes on Escape, once", () => {
    const onClose = vi.fn();
    render(
      <Drawer title="Trace" onClose={onClose}>
        <input aria-label="Field" />
      </Drawer>,
    );
    expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
    press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not close on an Escape that a child already handled", () => {
    const onClose = vi.fn();
    render(
      <Drawer title="Trace" onClose={onClose}>
        <input aria-label="Field" onKeyDown={(e) => e.key === "Escape" && e.preventDefault()} />
      </Drawer>,
    );
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Field" }), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the Modal on top of it on Escape, then the Drawer on the next one", () => {
    const onDrawerClose = vi.fn();
    const onModalClose = vi.fn();
    function Host() {
      const [modal, setModal] = React.useState(true);
      return (
        <Drawer title="Trace" onClose={onDrawerClose}>
          <button>In drawer</button>
          {modal && (
            <Modal
              title="Confirm"
              onClose={() => {
                onModalClose();
                setModal(false);
              }}
            >
              <button>In modal</button>
            </Modal>
          )}
        </Drawer>
      );
    }
    render(<Host />);
    press("Escape");
    expect(onModalClose).toHaveBeenCalledTimes(1);
    expect(onDrawerClose).not.toHaveBeenCalled();
    press("Escape");
    expect(onDrawerClose).toHaveBeenCalledTimes(1);
  });
});
