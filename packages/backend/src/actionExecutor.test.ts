import type { SDK } from "caido:plugin";
import { describe, expect, it, vi } from "vitest";

import { executeAction } from "./actionExecutor";
import type { ActionName, ActionRequest } from "./types";

function action(
  name: ActionName,
  input: Record<string, unknown>,
): ActionRequest {
  return {
    id: "action-1",
    sessionId: "session-1",
    name,
    input,
    summary: "test",
    impactPreview: "test",
    status: "APPROVED",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function fixture(inScope = true) {
  const spec = {
    headers: new Map<string, string>(),
    body: "",
    setHeader(name: string, value: string) {
      this.headers.set(name, value);
    },
    setBody(value: string) {
      this.body = value;
    },
  };
  const request = {
    getId: () => "req-1",
    getMethod: () => "POST",
    getUrl: () => "https://example.test/login",
    getRaw: () => ({ toText: () => "POST /login HTTP/1.1\r\n\r\n" }),
    toSpec: () => spec,
  };
  const response = {
    getId: () => "resp-1",
    getCode: () => 200,
    getRaw: () => ({ toText: () => "HTTP/1.1 200 OK\r\n\r\nok" }),
  };
  const query = {
    filter: vi.fn(() => query),
    first: vi.fn(() => query),
    execute: vi.fn(() =>
      Promise.resolve({
        items: [{ request, response }],
        pageInfo: { hasNextPage: false },
      }),
    ),
  };
  const sdk = {
    requests: {
      get: vi.fn(() => Promise.resolve({ request, response })),
      query: vi.fn(() => query),
      inScope: vi.fn(() => inScope),
      send: vi.fn(() => Promise.resolve({ request, response })),
    },
    replay: {
      createSession: vi.fn(() => Promise.resolve({ getId: () => "replay-1" })),
    },
    findings: {
      create: vi.fn(() => Promise.resolve({ getId: () => "finding-1" })),
    },
  };
  return { sdk: sdk as unknown as SDK, spec, query, rawSdk: sdk };
}

describe("executeAction", () => {
  it("fetches a request and response from history", async () => {
    const { sdk } = fixture();
    const result = await executeAction(
      sdk,
      action("fetchRequest", { requestId: "req-1" }),
    );
    expect(result).toMatchObject({
      requestId: "req-1",
      method: "POST",
      responseStatus: 200,
    });
  });

  it("runs a bounded HTTPQL query", async () => {
    const { sdk, query } = fixture();
    const result = await executeAction(
      sdk,
      action("httpqlSearch", { query: "req.host.eq:example.test", limit: 25 }),
    );
    expect(query.filter).toHaveBeenCalledWith("req.host.eq:example.test");
    expect(query.first).toHaveBeenCalledWith(25);
    expect(result["count"]).toBe(1);
  });

  it("creates an in-scope Replay draft with explicit modifications", async () => {
    const { sdk, spec, rawSdk } = fixture();
    const result = await executeAction(
      sdk,
      action("createReplayDraft", {
        fromRequestId: "req-1",
        modifications: {
          setHeaders: [{ name: "X-Test", value: "one" }],
          setBody: "changed",
        },
      }),
    );
    expect(spec.headers.get("X-Test")).toBe("one");
    expect(spec.body).toBe("changed");
    expect(rawSdk.replay.createSession).toHaveBeenCalledWith(spec);
    expect(result).toMatchObject({ replaySessionId: "replay-1", sent: false });
  });

  it("blocks an out-of-scope send", async () => {
    const { sdk, rawSdk } = fixture(false);
    await expect(
      executeAction(sdk, action("sendRequestInScope", { requestId: "req-1" })),
    ).rejects.toThrow(/Out-of-scope/);
    expect(rawSdk.requests.send).not.toHaveBeenCalled();
  });

  it("sends an approved in-scope request and records the response", async () => {
    const { sdk, rawSdk } = fixture();
    const result = await executeAction(
      sdk,
      action("sendRequestInScope", { requestId: "req-1" }),
    );
    expect(rawSdk.requests.send).toHaveBeenCalledWith(expect.anything(), {
      save: true,
      plugins: true,
    });
    expect(result).toMatchObject({ requestId: "req-1", status: 200 });
  });

  it("creates an in-scope finding draft", async () => {
    const { sdk, rawSdk } = fixture();
    const result = await executeAction(
      sdk,
      action("createFindingDraft", {
        requestId: "req-1",
        title: "Candidate issue",
        description: "Review manually",
      }),
    );
    expect(rawSdk.findings.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Candidate issue",
        reporter: "AI Companion (draft)",
      }),
    );
    expect(result).toMatchObject({ findingId: "finding-1", draft: true });
  });
});
