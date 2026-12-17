/* providers.tsx — client provider stack: React Query + Theme + active Repo. */
"use client";

import React from "react";
import {
  QueryClient,
  QueryClientProvider,
  QueryCache,
  MutationCache,
} from "@tanstack/react-query";
import { ThemeProvider } from "./theme";
import { RepoProvider } from "./repo-context";
import { ToastProvider, notify } from "./toast";
import { ApiError } from "./api";

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}

/**
 * A `meta.silent` mutation shows its error on the screen that started it. If that screen is gone
 * when the request fails (the dialog was closed, so its `useMutation` observer is removed), the
 * error would vanish. A mutation that also sets `meta.closedMessage` (error → our own text) gets
 * one toast in that case, and none while the screen is still mounted.
 */
type ClosedMessage = (error: unknown) => string;

export function createQueryClient(): QueryClient {
  const observers = new WeakMap<object, number>();
  const mutationCache = new MutationCache({
    onError: (err, _variables, _context, mutation) => {
      if (mutation.meta?.silent) {
        const closedMessage = mutation.meta.closedMessage as ClosedMessage | undefined;
        if (typeof closedMessage === "function" && !observers.get(mutation)) notify.error(closedMessage(err));
        return;
      }
      notify.error(errorMessage(err));
    },
  });
  mutationCache.subscribe((event) => {
    if (event.type !== "observerAdded" && event.type !== "observerRemoved") return;
    const count = (observers.get(event.mutation) ?? 0) + (event.type === "observerAdded" ? 1 : -1);
    observers.set(event.mutation, Math.max(0, count));
  });
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
    },
    // Global error surfacing (errors anywhere → toast). Mutations
    // toast (they are user actions). Queries only toast on network/5xx —
    // expected 4xx like a 404 "no tour yet" stay silent for inline empty states.
    // A query or mutation with `meta.silent` shows its own error and never toasts.
    queryCache: new QueryCache({
      onError: (err, query) => {
        if (query.meta?.silent) return;
        const status = err instanceof ApiError ? err.status : 500;
        if (status === 0 || status >= 500) notify.error(errorMessage(err));
      },
    }),
    mutationCache,
  });
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = React.useState(createQueryClient);
  return (
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <ToastProvider>
          <RepoProvider>{children}</RepoProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
