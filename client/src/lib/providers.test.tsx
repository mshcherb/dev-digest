/* Global error toasts: a mutation toasts unless it says `meta.silent` (its own screen shows the error). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider, useMutation } from "@tanstack/react-query";
import {
  useConfirmEvalCase,
  useCreateEvalCase,
  useDeleteEvalCase,
  useStartEvalRun,
  useUpdateEvalCase,
} from "./hooks/evals";
import { createQueryClient } from "./providers";
import { notify } from "./toast";

const render = <T,>(hook: () => T) => {
  const client = createQueryClient();
  return renderHook(hook, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("mutation errors", () => {
  it("toasts a failed mutation without meta", async () => {
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    const view = render(() => useMutation({ mutationFn: () => Promise.reject(new Error("Boom")) }));
    act(() => view.result.current.mutate());
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    // the global handler tells the user once, with the error text
    expect(toast.mock.calls.map((c) => c[0])).toEqual(["Boom"]);
  });

  it("stays silent for a failed mutation with meta.silent", async () => {
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    const view = render(() =>
      useMutation({ mutationFn: () => Promise.reject(new Error("Boom")), meta: { silent: true } }),
    );
    act(() => view.result.current.mutate());
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    // the caller shows the error itself, so no toast
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    ["create", () => useCreateEvalCase("f1")],
    ["update", () => useUpdateEvalCase("c1")],
    ["confirm", () => useConfirmEvalCase()],
    ["delete", () => useDeleteEvalCase()],
    ["start run", () => useStartEvalRun("a1")],
  ])("eval mutation %s reports its error only through its screen", async (_name, hook) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: { code: "x", message: "Server text" } }), { status: 500 })),
    );
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    const view = render(hook as () => { mutate: (v: never) => void; isError: boolean });
    act(() => view.result.current.mutate("c1" as never));
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    // the dialog or the list shows the message, a toast would repeat it
    expect(toast).not.toHaveBeenCalled();
  });
});
