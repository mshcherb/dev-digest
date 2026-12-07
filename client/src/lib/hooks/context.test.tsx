import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { renderHook, waitFor, act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi } from "vitest";
import { mockApi } from "@/test/render";
import type { AgentContext, ProjectDocumentList } from "@devdigest/shared";
import {
  contextKeys,
  useAgentContext,
  useContextFiles,
  useReindexContext,
  useSetAgentContext,
} from "./context";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const doc = (path: string) => ({
  path,
  source: "specs" as const,
  size_bytes: 10,
  tokens: 5,
  used_by: { agents: 0, skills: 0 },
});
const list = (...paths: string[]): ProjectDocumentList => ({
  repo_id: "r1",
  documents: paths.map(doc),
  total_found: paths.length,
  tokens_total: paths.length * 5,
});

function wrapperFor(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe("context hooks", () => {
  it("AC-06: reindex replaces the cached list without a refetch of the page", async () => {
    const api = mockApi({
      "GET /repos/r1/context": () => ({ body: list("specs/a.md") }),
      "POST /repos/r1/context/reindex": () => ({ body: list("specs/a.md", "specs/b.md") }),
    });
    const client = newClient();
    const { result } = renderHook(
      () => ({ files: useContextFiles("r1"), reindex: useReindexContext() }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(result.current.files.data?.documents).toHaveLength(1));
    await act(async () => {
      await result.current.reindex.mutateAsync("r1");
    });
    await waitFor(() => expect(result.current.files.data?.documents).toHaveLength(2));
    expect(api.sent("GET", "/repos/r1/context")).toHaveLength(1);
    expect(api.sent("POST", "/repos/r1/context/reindex")).toHaveLength(1);
  });

  it("AC-09: the PUT body holds the ordered paths only", async () => {
    const stored: AgentContext = {
      agent_id: "a1",
      repo_id: "r1",
      attached: [{ path: "specs/a.md", source: "specs", tokens: 5, missing: false }],
      inherited: [],
      tokens_total: 5,
    };
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    const api = mockApi({
      "GET /agents/a1/context": () => ({ body: stored }),
      "PUT /agents/a1/context": async () => {
        await held;
        return { body: stored };
      },
    });
    const client = newClient();
    const { result } = renderHook(
      () => ({ ctx: useAgentContext("a1", "r1"), set: useSetAgentContext("a1", "r1") }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(result.current.ctx.data).toBeDefined());
    await act(async () => {
      result.current.set.mutate(["specs/b.md", "specs/a.md"]);
    });
    // Optimistic: the new order is in the cache at once.
    await waitFor(() =>
      expect(
        client.getQueryData<AgentContext>(contextKeys.agent("a1", "r1"))?.attached.map((d) => d.path),
      ).toEqual(["specs/b.md", "specs/a.md"]),
    );
    await waitFor(() => expect(api.sent("PUT", "/agents/a1/context")).toHaveLength(1));
    release();
    expect(api.sent("PUT", "/agents/a1/context")[0]!.body).toEqual({
      paths: ["specs/b.md", "specs/a.md"],
    });
    expect(api.requests.find((r) => r.method === "PUT")!.path).toBe("/agents/a1/context");
  });
});
