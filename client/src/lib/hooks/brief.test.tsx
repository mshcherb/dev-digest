/* The brief hooks against a stubbed fetch: reading never generates, generating sends one request. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@/lib/providers";
import { ToastProvider } from "@/lib/toast";
import { mockApi, type ApiReply } from "@/test/render";
import { BRIEF, briefResponse } from "@/test/brief-fixture";
import { useGeneratePrBrief, usePrBrief } from "./brief";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GET = "GET /pulls/p1/brief";
const POST = "POST /pulls/p1/brief";

function open(updatedAt = 1) {
  const client = createQueryClient();
  const view = renderHook(
    (props: { updatedAt: number }) => ({
      brief: usePrBrief("p1", props.updatedAt),
      generate: useGeneratePrBrief("p1"),
    }),
    {
      initialProps: { updatedAt },
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <ToastProvider>{children}</ToastProvider>
        </QueryClientProvider>
      ),
    },
  );
  return view;
}

const posts = (http: ReturnType<typeof mockApi>) => http.requests.filter((r) => r.method === "POST");
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

describe("brief hooks", () => {
  it("AC-23: brief null is returned as is", async () => {
    const http = mockApi({ [GET]: () => ({ body: briefResponse(null) }) });
    const view = open();
    await waitFor(() => expect(view.result.current.brief.isSuccess).toBe(true));
    expect(view.result.current.brief.data).toEqual({ brief: null, stale: false });
    await settle();
    expect(posts(http)).toHaveLength(0);
  });

  it("AC-28: a stored brief causes no POST", async () => {
    const http = mockApi({ [GET]: () => ({ body: briefResponse(BRIEF) }) });
    const view = open();
    await waitFor(() => expect(view.result.current.brief.data?.brief?.summary).toBe(BRIEF.summary));
    await settle();
    expect(posts(http)).toHaveLength(0);
  });

  it("AC-33: a stale brief causes no POST", async () => {
    const http = mockApi({ [GET]: () => ({ body: briefResponse(BRIEF, true) }) });
    const view = open();
    await waitFor(() => expect(view.result.current.brief.data?.stale).toBe(true));
    await settle();
    expect(posts(http)).toHaveLength(0);
  });

  it("AC-03: two generate() calls during a held POST send one request", async () => {
    let release: (reply: ApiReply) => void = () => {};
    const http = mockApi({
      [GET]: () => ({ body: briefResponse(null) }),
      [POST]: () => new Promise<ApiReply>((resolve) => (release = resolve)),
    });
    const view = open();
    await waitFor(() => expect(view.result.current.brief.isSuccess).toBe(true));

    act(() => {
      view.result.current.generate.generate();
      view.result.current.generate.generate();
    });
    await waitFor(() => expect(view.result.current.generate.isPending).toBe(true));
    act(() => view.result.current.generate.generate());
    expect(posts(http)).toHaveLength(1);

    release({ body: briefResponse(BRIEF) });
    await waitFor(() => expect(view.result.current.generate.isPending).toBe(false));
    expect(posts(http)).toHaveLength(1);
  });

  it("AC-29: a successful POST replaces the cached brief", async () => {
    mockApi({
      [GET]: () => ({ body: briefResponse({ ...BRIEF, summary: "Old" }, true) }),
      [POST]: () => ({ body: briefResponse(BRIEF) }),
    });
    const view = open();
    await waitFor(() => expect(view.result.current.brief.data?.brief?.summary).toBe("Old"));

    act(() => view.result.current.generate.generate());
    await waitFor(() => expect(view.result.current.brief.data?.brief?.summary).toBe(BRIEF.summary));
    expect(view.result.current.brief.data?.stale).toBe(false);
  });

  it("AC-34: a new prUpdatedAt sends a second GET", async () => {
    const http = mockApi({ [GET]: () => ({ body: briefResponse(BRIEF) }) });
    const view = open();
    await waitFor(() => expect(view.result.current.brief.isSuccess).toBe(true));
    view.rerender({ updatedAt: 2 });
    await waitFor(() => expect(http.sent("GET", "/pulls/p1/brief")).toHaveLength(2));
  });

  it("AC-02: nothing is read before the PR data has loaded", async () => {
    const http = mockApi({ [GET]: () => ({ body: briefResponse(null) }) });
    open(0);
    await settle();
    expect(http.requests).toHaveLength(0);
  });
});
