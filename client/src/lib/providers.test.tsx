/* Global error toasts: a mutation toasts unless it says `meta.silent` (its own screen shows the error). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider, useMutation } from "@tanstack/react-query";
import {
  useConfirmEvalCase,
  useCreateEvalCase,
  useCreateManualEvalCase,
  useDeleteEvalCase,
  useStartEvalRun,
  usePromoteEvalRun,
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

describe("eval mutations whose screen closed before the request failed", () => {
  const failing = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: { code: "internal", message: "Server text" } }), { status: 500 })),
    );
  const ok = () => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, run_id: "r" }), { status: 200 })));
  const hooks = [
    ["create from a finding", () => useCreateEvalCase("f1"), "Could not save the eval case."],
    ["update", () => useUpdateEvalCase("c1"), "Could not save the eval case."],
    ["confirm", () => useConfirmEvalCase(), "Could not confirm the eval case."],
    ["delete", () => useDeleteEvalCase(), "Could not delete the eval case."],
    ["start run", () => useStartEvalRun("a1"), "Could not start the eval run."],
    ["create by hand", () => useCreateManualEvalCase("a1"), "Could not save the eval case."],
    ["promote", () => usePromoteEvalRun(), "Could not save the agent as a new version."],
  ] as const;

  // Settle the request after the hook was unmounted.
  async function failAfterUnmount(hook: () => unknown, variables: unknown) {
    const view = render(hook as () => { mutate: (v: never) => void });
    act(() => view.result.current.mutate(variables as never));
    view.unmount();
    await new Promise((r) => setTimeout(r, 30));
  }

  it.each(hooks)("AC-93: %s: closed, then failed → exactly one toast, naming the action in our text", async (_n, hook, text) => {
    failing();
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    await failAfterUnmount(hook, "c1");
    // Our own text for the action that failed, never the server's.
    expect(toast.mock.calls.map((c) => c[0])).toEqual([text]);
  });

  it.each(hooks)("AC-93: %s: still open when it fails → no toast (the screen shows it inline)", async (_n, hook) => {
    failing();
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    const view = render(hook as () => { mutate: (v: never) => void; isError: boolean });
    act(() => view.result.current.mutate("c1" as never));
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    expect(toast).not.toHaveBeenCalled();
  });

  it.each(hooks)("AC-93: %s: closed, then succeeded → no error at all", async (_n, hook) => {
    ok();
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    await failAfterUnmount(hook, "c1");
    expect(toast).not.toHaveBeenCalled();
  });

  it("AC-93: a silent mutation without a closed message, and any other mutation, behave as before", async () => {
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    const silent = render(() => useMutation({ mutationFn: () => new Promise((_, no) => setTimeout(() => no(new Error("Boom")), 10)), meta: { silent: true } }));
    act(() => silent.result.current.mutate());
    silent.unmount();
    const plain = render(() => useMutation({ mutationFn: () => new Promise((_, no) => setTimeout(() => no(new Error("Plain")), 10)) }));
    act(() => plain.result.current.mutate());
    plain.unmount();
    await new Promise((r) => setTimeout(r, 40));
    // The silent one stays silent; the plain one toasts as always (the server's text, as before).
    expect(toast.mock.calls.map((c) => c[0])).toEqual(["Plain"]);
  });

  it("AC-93: a mutation that is run again by the same mounted screen toasts nothing for a failure it shows inline", async () => {
    failing();
    const toast = vi.spyOn(notify, "error").mockImplementation(() => {});
    const view = render(() => useStartEvalRun("a1"));
    act(() => view.result.current.mutate(undefined));
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    act(() => view.result.current.mutate("c1"));
    await waitFor(() => expect(view.result.current.isPending).toBe(false));
    expect(toast).not.toHaveBeenCalled();
  });
});
