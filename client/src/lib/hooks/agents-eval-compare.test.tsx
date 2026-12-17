import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { createQueryClient } from "../providers";
import { useDeleteAgent, useUpdateAgent } from "./agents";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Buttons() {
  const update = useUpdateAgent();
  const del = useDeleteAgent();
  return (
    <>
      <button onClick={() => update.mutate({ id: "ag1", patch: { name: "x" } })}>save</button>
      <button onClick={() => del.mutate("ag1")}>delete</button>
    </>
  );
}

describe("agent changes and eval comparisons", () => {
  const run = async (label: string) => {
    mockApi({
      "PUT /agents/ag1": () => ({ body: { id: "ag1", name: "x", version: 2 } }),
      "DELETE /agents/ag1": () => ({ body: { ok: true } }),
    });
    const client = createQueryClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    renderWithProviders(<Buttons />, { client });
    fireEvent.click(screen.getByText(label));
    await waitFor(() =>
      expect(spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey))).toContain(
        JSON.stringify(["agent-evals", "compare"]),
      ),
    );
  };

  it("AC-88: saving an agent invalidates the eval comparisons (their Promote state depends on it)", async () => {
    await run("save");
  });

  it("AC-88: deleting an agent invalidates the eval comparisons", async () => {
    await run("delete");
  });
});
