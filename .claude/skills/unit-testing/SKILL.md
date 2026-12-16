---
name: unit-testing
description: "Rules for writing plain Vitest unit tests (*.test.ts) in DevDigest server, reviewer-core and client logic: a fixed clock with fake timers, cleanup after every test, doubles only at I/O boundaries, LLM calls through a fake provider, no snapshots of dynamic output, and a comment with the expected behaviour before every assertion. Use whenever you write, fix or review a *.test.ts file, even a one-line test, or when a test touches time, dates, timers, network, files, the database or an LLM. Not for integration tests (*.it.test.ts), React component tests (*.test.tsx, see react-testing-library) or e2e flows."
---

# Unit testing

Rules for ordinary unit tests: `*.test.ts` files run by Vitest without Docker, network or a database.
They apply in `server/`, `reviewer-core/` and the plain-logic tests of `client/`. When a package's `CLAUDE.md`
or its neighbouring tests disagree with this skill, the package wins.

Out of scope: `*.it.test.ts` (real Postgres), `*.test.tsx` component tests (`react-testing-library` skill),
e2e flows (`e2e/specs/*.flow.json`).

A unit test must give the same result on every machine, at any time of day, in any order, alone or in a
parallel run. Each rule below removes one source of flakiness or of a test that passes for the wrong reason.

## 1. Fixed clock

Code that reads the current time (`Date.now()`, `new Date()`, timeouts, intervals, "expires after N days")
gets a frozen clock. A test never depends on the real time or on real waiting.

- Call `vi.useFakeTimers()` and pin the time with `vi.setSystemTime(...)` to a literal ISO date
  (`'2026-01-15T12:00:00Z'`, with `Z`, so the time zone of the machine does not matter).
- Build every other date in the test from that same constant, never from `new Date()` at test time.
- Move time with `vi.advanceTimersByTime(ms)` / `await vi.advanceTimersByTimeAsync(ms)`, never with a real
  `setTimeout` or `sleep`.
- Test both sides of every time boundary: just before, exactly at, and just after it. First list every limit
  the code compares with (each `<`, `<=`, `>`, `>=`), then write for each one at least a test at `limit - 1` ms
  and a test exactly at `limit`. A value from the middle of a range proves no boundary.

```ts
// BAD: depends on today's date and on the machine's time zone
const token = { issuedAt: new Date(Date.now() - 8 * DAY) };

// GOOD
const NOW = new Date('2026-01-15T12:00:00Z');
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
const token = { issuedAt: new Date(NOW.getTime() - 8 * DAY) };
```

## 2. Clean up after every test

No state leaks from one test into the next. Whatever a test changes globally, an `afterEach` restores, so it
is undone even when the test fails halfway.

- Fake timers: `vi.useRealTimers()` in `afterEach`, in every file that calls `vi.useFakeTimers()`.
- Spies and mocks: `vi.restoreAllMocks()` in `afterEach` (also undoes `vi.spyOn`).
- Globals and env: `vi.stubGlobal` / `vi.stubEnv`, undone with `vi.unstubAllGlobals()` /
  `vi.unstubAllEnvs()`; never assign `process.env.X` or `globalThis.fetch` by hand. `vi.restoreAllMocks()` does
  not undo `vi.stubGlobal`: a file that stubs a global always calls `vi.unstubAllGlobals()` in `afterEach`.
- Resources: an app built with `buildApp(...)` is closed with `await app.close()`; temporary files and
  directories are removed.
- Create fresh fixtures and fakes in `beforeEach` or inside the test; never share a mutable object between
  tests.

```ts
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
```

## 3. Doubles only at I/O boundaries

Replace only what leaves the process: network, GitHub, git, the file system, the database, the LLM, the
clock. The code under test, its own helpers and pure functions run for real.

- Never mock the function or module under test, and never mock a pure helper it calls: then the test checks
  the mock, not the code.
- In `server/`, use the adapter doubles from `src/adapters/mocks.ts` (`MockGitHubClient`, `MockGitClient`,
  `MockEmbedder`, `MockCodeIndex`, …) or an in-memory fake of an application port. Override every adapter the
  code path touches, secrets included; a unit test never reaches a real key, network or database.
- In `server/` tests that build the app, point `DATABASE_URL` at an unreachable address
  (`postgres://devdigest:devdigest@127.0.0.1:1/devdigest`), never at the development database.
- Prefer a fake passed in (dependency injection) over `vi.mock('module')`. Use `vi.mock` only for a boundary
  module that cannot be injected.
- Assert on the outcome (return value, thrown error, state of the fake). Check calls on a double only when
  the call itself is the behaviour (for example "sends exactly one request").

```ts
// BAD: the unit under test is mocked, the test proves nothing
vi.mock('../src/auth/token', () => ({ isTokenExpired: () => true }));

// GOOD: only the git boundary is replaced; the function under test runs for real
const git = new MockGitClient({ diff: fixtureDiff });
const files = await listChangedFiles({ git }, repo);
```

## 4. LLM through a fake provider

A unit test never calls a real model. Every LLM call goes through a fake `LLMProvider` that returns a fixed,
schema-valid answer.

- Use `MockLLMProvider` from `server/src/adapters/mocks.ts` (reviewer-core tests import it from
  `../../server/src/adapters/mocks.js`). Pass the answer as `{ structured: fixture }`, as
  `{ structuredBySchema: { SchemaName: fixture } }` for multi-step flows, or as `{ completionText }`.
- The fixture must satisfy the request's Zod schema; `MockLLMProvider` throws otherwise, which is the point.
- Check what was sent to the model through `llm.calls` (method and request), not by spying on internals.
- Cover the failure paths too: a provider that throws, an answer that fails the schema, an empty answer.
- No API keys, no provider env vars, no network, no retries against a live model.

```ts
const llm = new MockLLMProvider('openai', { structured: { findings: [] } });
const out = await runReview({ llm, git: new MockGitClient() }, input);
// the model is asked exactly once, through the structured call
expect(llm.calls.map((c) => c.method)).toEqual(['completeStructured']);
```

## 5. No snapshots of dynamic output

Do not use `toMatchSnapshot()` or `toMatchInlineSnapshot()` for output that contains time, ids, random
values, ordering from a set or map, model text, paths or anything else that changes between runs. A snapshot
is regenerated with `-u` and then passes no matter what the code does.

- Assert exact values of the fields that matter: `toEqual` on a normalised object, `toBe` on a string,
  `toHaveLength`, `toContain` for one required item.
- For a value that is legitimately dynamic, assert its shape (`expect.any(String)`,
  `expect.stringMatching(/^[0-9a-f-]{36}$/)`) instead of freezing it.
- Never run Vitest with `-u` / `--update` to make a test pass.

```ts
// BAD
expect(buildSummary(review)).toMatchSnapshot();

// GOOD
const summary = buildSummary(review);
// the summary counts the two critical findings and keeps the PR title
expect(summary).toEqual({ title: 'Fix login', critical: 2, generatedAt: NOW.toISOString() });
```

## 6. A comment with the expected behaviour before every assertion

Directly above every `expect(...)`, on the line before it, write a one-line comment that states the expected
behaviour in domain words: what should happen and, where it is not obvious, why. It is the requirement the
assertion proves, not a paraphrase of the code.

- Say the behaviour, not the mechanics: "a token issued 31 days ago has expired", not "expect returns true".
- Each assertion has its own comment, also when several `expect`s follow each other: a reader must see what
  each one proves, and a shared comment hides that. If two `expect`s would get the same comment, merge them
  into one assertion (for example `toEqual` on an object).
- This holds for every `expect` in the file, the last test as well as the first, and for one-line tests and
  `expect(() => …).toThrow(…)` too. A test name does not replace the comment.
- When the test name carries a requirement id (`AC-03: …`), the comments explain the individual checks
  inside it.

```ts
it('treats a token issued exactly 30 days ago as valid', () => {
  const issuedAt = new Date(NOW.getTime() - 30 * DAY);
  // the 30-day limit is inclusive: a token exactly at the limit is still valid
  expect(isTokenExpired({ issuedAt })).toBe(false);
});
```

```ts
// BAD: the second and third expect have no comment of their own
// the open PR is returned
expect(prs).toHaveLength(1);
expect(prs[0].number).toBe(2);
expect(prs[0].author).toBe('ghost');

// GOOD: one assertion, one comment
// the open PR is returned, and a deleted author is shown as ghost
expect(prs).toEqual([{ number: 2, author: 'ghost' }]);
```

## Checklist before you finish a test file

1. Time is frozen with `vi.useFakeTimers()` + `vi.setSystemTime(<literal ISO date>)` wherever the code reads
   the clock, and `vi.useRealTimers()` runs in `afterEach`.
2. Every mock, stub, env change and resource is undone after each test.
3. Only I/O boundaries are replaced; the unit under test runs for real.
4. Every LLM call goes through `MockLLMProvider` (or an equivalent fake), never a real model.
5. No `toMatchSnapshot` / `toMatchInlineSnapshot` on dynamic output; exact or shape assertions instead.
6. Every limit in the code has a test just below it and a test exactly at it.
7. Every `expect` has a comment with the expected behaviour directly above it. Go through the file once more and
   check the line above each `expect`.
