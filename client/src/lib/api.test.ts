import { describe, it, expect, afterEach, vi } from "vitest";
import { ApiError, apiFetch, apiFetchBlob } from "./api";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(res: Response | Error) {
  const fn = vi.fn(async (..._args: unknown[]) => {
    if (res instanceof Error) throw res;
    return res;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("apiFetchBlob", () => {
  it("AC-24: returns the blob and the file name of the content-disposition header", async () => {
    stubFetch(
      new Response("zip-bytes", {
        status: 200,
        headers: { "content-disposition": 'attachment; filename="devdigest-ci-reviewer.zip"' },
      }),
    );
    const out = await apiFetchBlob("/agents/ag1/export-ci", { method: "POST", body: "{}" });
    expect(await out.blob.text()).toBe("zip-bytes");
    expect(out.filename).toBe("devdigest-ci-reviewer.zip");
  });

  it("AC-24: the file name is null without a content-disposition header", async () => {
    stubFetch(new Response("x", { status: 200 }));
    expect((await apiFetchBlob("/x")).filename).toBeNull();
  });

  it("AC-24: an RFC 5987 file name is decoded", async () => {
    stubFetch(
      new Response("x", { headers: { "content-disposition": "attachment; filename*=UTF-8''a%20b.zip" } }),
    );
    expect((await apiFetchBlob("/x")).filename).toBe("a b.zip");
  });

  it("AC-24: an error envelope becomes an ApiError with code, status and details", async () => {
    stubFetch(
      new Response(
        JSON.stringify({ error: { code: "ci_workflow_invalid", message: "bad", details: { rules: [{ id: "a", message: "m" }] } } }),
        { status: 422 },
      ),
    );
    const err = await apiFetchBlob("/x", { method: "POST", body: "{}" }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: "ci_workflow_invalid", message: "bad" });
    expect((err as ApiError).details).toEqual({ rules: [{ id: "a", message: "m" }] });
  });

  it("AC-24: an unreachable API becomes a network_error ApiError", async () => {
    stubFetch(new TypeError("fetch failed"));
    const err = await apiFetchBlob("/x").catch((e) => e);
    expect(err).toMatchObject({ status: 0, code: "network_error" });
  });
});

describe("apiFetch", () => {
  it("still returns JSON and sends a JSON content-type only with a body", async () => {
    const fn = stubFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    expect(await apiFetch("/x")).toEqual({ ok: true });
    expect((fn.mock.calls[0]![1] as RequestInit).headers).toEqual({});
  });
});
