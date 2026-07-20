import { describe, expect, it } from "vitest";

import {
  ACTION_DESCRIPTORS,
  createActionRequest,
  generateApprovalToken,
  impactPreview,
  summarize,
  validateActionInput,
  verifyApproval,
} from "./actions";
import type { ActionApproval, ActionRequest } from "./types";

describe("actions", () => {
  it("exposes five action descriptors", () => {
    expect(Object.keys(ACTION_DESCRIPTORS)).toHaveLength(5);
  });

  it("rejects unknown action names", () => {
    const result = validateActionInput("unknown" as never, {});
    expect(result.kind).toBe("Error");
  });

  it("requires the requestId for fetchRequest", () => {
    const result = validateActionInput("fetchRequest", {});
    expect(result.kind).toBe("Error");
    if (result.kind === "Error") {
      expect(result.error).toMatch(/requestId/);
    }
  });

  it("rejects payloads with the wrong type", () => {
    const result = validateActionInput("fetchRequest", { requestId: 123 });
    expect(result.kind).toBe("Error");
  });

  it("accepts a well-formed payload", () => {
    const result = validateActionInput("fetchRequest", {
      requestId: "req_123",
    });
    expect(result.kind).toBe("Ok");
  });

  it("validates fields inside header modifications", () => {
    const result = validateActionInput("sendRequestInScope", {
      requestId: "req_123",
      modifications: { setHeaders: [{ name: "X-Test" }] },
    });
    expect(result).toEqual({
      kind: "Error",
      error: "modifications.setHeaders[*].value is required",
    });
  });

  it("creates a pending request when approval is required", () => {
    const request = createActionRequest({
      id: "act_1",
      sessionId: "s1",
      name: "sendRequestInScope",
      input: { requestId: "req_1" },
      provider: "OLLAMA",
      cloudOnly: false,
      expiresInSeconds: 60,
    });
    expect(request.status).toBe("PENDING");
    expect(request.approvalToken).toMatch(/[A-Z2-9]{5}/);
  });

  it("auto-approves read-only actions", () => {
    const request = createActionRequest({
      id: "act_2",
      sessionId: "s1",
      name: "fetchRequest",
      input: { requestId: "req_1" },
      provider: "OLLAMA",
      cloudOnly: false,
      expiresInSeconds: 60,
    });
    expect(request.status).toBe("APPROVED");
  });

  it("generates a non-empty approval token", () => {
    expect(generateApprovalToken().length).toBeGreaterThan(8);
  });

  it("verifies a valid approval", () => {
    const request: ActionRequest = createActionRequest({
      id: "act_3",
      sessionId: "s1",
      name: "sendRequestInScope",
      input: { requestId: "req_1" },
      provider: "OLLAMA",
      cloudOnly: false,
      expiresInSeconds: 60,
    });
    expect(request.approvalToken).toBeDefined();
    const approval: ActionApproval = {
      actionId: request.id,
      token: request.approvalToken!,
    };
    expect(verifyApproval(request, approval).ok).toBe(true);
  });

  it("rejects a wrong approval token", () => {
    const request: ActionRequest = createActionRequest({
      id: "act_4",
      sessionId: "s1",
      name: "sendRequestInScope",
      input: { requestId: "req_1" },
      provider: "OLLAMA",
      cloudOnly: false,
      expiresInSeconds: 60,
    });
    const result = verifyApproval(request, {
      actionId: request.id,
      token: "ZZZZZZ",
    });
    expect(result.ok).toBe(false);
  });

  it("rejects an approval for a different action id", () => {
    const request = createActionRequest({
      id: "act_expected",
      sessionId: "s1",
      name: "sendRequestInScope",
      input: { requestId: "req_1" },
      provider: "OLLAMA",
      cloudOnly: false,
      expiresInSeconds: 60,
    });
    const result = verifyApproval(request, {
      actionId: "act_other",
      token: request.approvalToken ?? "",
    });
    expect(result).toEqual({ ok: false, error: "Approval action id mismatch" });
  });

  it("summarizes the action for the UI", () => {
    const text = summarize("createFindingDraft", {
      title: "Stored XSS in /search",
    });
    expect(text).toMatch(/Stored XSS/);
    expect(impactPreview("createFindingDraft")).toMatch(/draft/);
  });
});
