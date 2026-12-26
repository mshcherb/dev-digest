/* Shared harness for component tests that talk to the API through the real hooks: messages,
   a query client, toasts, and a `fetch` stub that records every request.
   The stub instead of MSW is deliberate: `lib/api.ts` is the only `fetch` caller, and this avoids
   a new dependency. */
import React from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { vi } from "vitest";
import { ToastProvider } from "@/lib/toast";
import agents from "../../messages/en/agents.json";
import skills from "../../messages/en/skills.json";
import conventions from "../../messages/en/conventions.json";
import brief from "../../messages/en/brief.json";
import blast from "../../messages/en/blast.json";
import context from "../../messages/en/context.json";
import evalMessages from "../../messages/en/eval.json";
import shell from "../../messages/en/shell.json";
import prReview from "../../messages/en/prReview.json";
import ci from "../../messages/en/ci.json";
import runs from "../../messages/en/runs.json";
import multiAgentReview from "../../messages/en/multiAgentReview.json";

/** `options.client`: pass the app's own `createQueryClient()` to test its global error handling. */
export function renderWithProviders(ui: React.ReactElement, options: { client?: QueryClient } = {}) {
  const client = options.client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ agents, skills, conventions, brief, blast, context, eval: evalMessages, shell, prReview, runs, multiAgentReview, ci }}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { ...view, client };
}

export interface ApiRequest {
  method: string;
  path: string;
  /** Query string parameters of the URL (`mockApi` still matches routes by path only). */
  query: Record<string, string>;
  body: unknown;
}

export interface ApiReply {
  status?: number;
  body: unknown;
}

/** A route handler returns the reply, or a promise of it (to hold a request open). */
export type ApiHandler = (req: ApiRequest) => ApiReply | Promise<ApiReply>;

/** Stub `fetch` with routes keyed `"METHOD /path"`; an unlisted route answers 404. */
export function mockApi(routes: Record<string, ApiHandler>) {
  const requests: ApiRequest[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const req: ApiRequest = {
        method: init?.method ?? "GET",
        path: new URL(url).pathname,
        query: Object.fromEntries(new URL(url).searchParams),
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      };
      requests.push(req);
      const handler = routes[`${req.method} ${req.path}`];
      const reply: ApiReply = handler
        ? await handler(req)
        : { status: 404, body: { error: { code: "not_found", message: "No such route" } } };
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    }),
  );
  return {
    requests,
    sent: (method: string, path: string) =>
      requests.filter((r) => r.method === method && r.path === path),
  };
}
