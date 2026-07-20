import { describe, expect, it, vi } from "vitest";

import type { ProviderAdapter } from "./adapters/types";
import { Orchestrator } from "./orchestrator";
import { DEFAULT_SETTINGS } from "./store";
import type { CompanionStore } from "./store";
import type {
  ChatMessage,
  CompanionSettings,
  ProviderId,
  SessionSummary,
  TurnContext,
} from "./types";

function session(provider: ProviderId = "CODEX"): SessionSummary {
  return {
    id: "session-1",
    projectId: "project-1",
    title: "Test",
    taskMode: "SECURITY_REVIEW",
    provider,
    model: "selected-model",
    language: "EN",
    messageCount: 0,
    attachmentCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function storeFor(summary: SessionSummary): CompanionStore {
  return {
    getSessionSummary: vi.fn(() => Promise.resolve(summary)),
    appendAttachment: vi.fn((sessionId, attachment) =>
      Promise.resolve({
        ...attachment,
        id: "attachment-1",
        sessionId,
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
    ),
    appendMessage: vi.fn((sessionId, message) =>
      Promise.resolve({
        ...message,
        id: "message-1",
        sessionId,
        createdAt: "2026-01-01T00:00:00.000Z",
      } as ChatMessage),
    ),
  } as unknown as CompanionStore;
}

function settings(patch: Partial<CompanionSettings> = {}): CompanionSettings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

function events() {
  return { onStatus: vi.fn(), onDelta: vi.fn() };
}

describe("Orchestrator", () => {
  it("uses the session provider and passes saved settings and model", async () => {
    const invoke = vi.fn((context: TurnContext) =>
      Promise.resolve({
        provider: "CODEX" as const,
        model: context.model ?? "",
        text: "review complete",
        durationMs: 12,
        tokenEstimate: { input: 4, output: 3 },
      }),
    );
    const adapter: ProviderAdapter = {
      id: "CODEX",
      health: () =>
        Promise.resolve({
          provider: "CODEX",
          available: true,
          cloudOnly: true,
          defaultTimeoutSeconds: 300,
          maxTimeoutSeconds: 1800,
          maxInputBytes: 1_000_000,
          maxOutputBytes: 100_000,
        }),
      invoke,
    };
    const factory = vi.fn(() => adapter);
    const companion = new Orchestrator(storeFor(session()), factory);

    const result = await companion.send(
      "session-1",
      "project-1",
      { sessionId: "session-1", text: "Review this" },
      settings({ codexExecutable: "/custom/codex" }),
      events(),
    );

    expect(factory).toHaveBeenCalledWith(
      "CODEX",
      expect.objectContaining({ codexExecutable: "/custom/codex" }),
      "selected-model",
    );
    expect(invoke).toHaveBeenCalledWith(
      expect.objectContaining({ model: "selected-model", language: "EN" }),
      "SECURITY_REVIEW",
      expect.objectContaining({ abortSignal: expect.any(AbortSignal) }),
    );
    expect(result.content).toBe("review complete");
  });

  it("redacts structured HTTP attachments before invoking a cloud adapter", async () => {
    let captured: TurnContext | undefined;
    const adapter: ProviderAdapter = {
      id: "CODEX",
      health: () =>
        Promise.resolve({
          provider: "CODEX",
          available: true,
          cloudOnly: true,
          defaultTimeoutSeconds: 300,
          maxTimeoutSeconds: 1800,
          maxInputBytes: 1_000_000,
          maxOutputBytes: 100_000,
        }),
      invoke: (context) => {
        captured = context;
        return Promise.resolve({
          provider: "CODEX",
          model: "selected-model",
          text: "done",
          durationMs: 1,
          tokenEstimate: { input: 1, output: 1 },
        });
      },
    };
    const companion = new Orchestrator(storeFor(session()), () => adapter);

    await companion.send(
      "session-1",
      "project-1",
      {
        sessionId: "session-1",
        text: "Review",
        attachments: [
          {
            kind: "REQUEST",
            requestId: "42",
            raw:
              "POST /?token=query-secret HTTP/1.1\r\n" +
              "Host: example.test\r\n" +
              "Authorization: short-secret\r\n" +
              "Content-Type: application/json\r\n\r\n" +
              '{"password":"hunter2"}',
          },
        ],
      },
      settings(),
      events(),
    );

    const serialized = JSON.stringify(captured);
    expect(serialized).not.toContain("short-secret");
    expect(serialized).not.toContain("query-secret");
    expect(serialized).not.toContain("hunter2");
    expect(serialized).toContain("untrusted input");
  });

  it("rejects sessions from another project before invoking a provider", async () => {
    const factory = vi.fn();
    const companion = new Orchestrator(storeFor(session()), factory);
    await expect(
      companion.send(
        "session-1",
        "another-project",
        { sessionId: "session-1", text: "hello" },
        settings(),
        events(),
      ),
    ).rejects.toThrow(/active project/);
    expect(factory).not.toHaveBeenCalled();
  });

  it("enforces the configured input byte limit after redaction", async () => {
    const adapter: ProviderAdapter = {
      id: "OLLAMA",
      health: () =>
        Promise.resolve({
          provider: "OLLAMA",
          available: true,
          cloudOnly: false,
          defaultTimeoutSeconds: 180,
          maxTimeoutSeconds: 600,
          maxInputBytes: 10,
          maxOutputBytes: 100_000,
        }),
      invoke: vi.fn(),
    };
    const companion = new Orchestrator(
      storeFor(session("OLLAMA")),
      () => adapter,
    );
    await expect(
      companion.send(
        "session-1",
        "project-1",
        { sessionId: "session-1", text: "this is larger than ten bytes" },
        settings({ maxInputBytes: 10 }),
        events(),
      ),
    ).rejects.toThrow(/configured limit/);
    expect(adapter.invoke).not.toHaveBeenCalled();
  });

  it("propagates user cancellation to the active adapter", async () => {
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const adapter: ProviderAdapter = {
      id: "OLLAMA",
      health: () =>
        Promise.resolve({
          provider: "OLLAMA",
          available: true,
          cloudOnly: false,
          defaultTimeoutSeconds: 180,
          maxTimeoutSeconds: 600,
          maxInputBytes: 1_000_000,
          maxOutputBytes: 100_000,
        }),
      invoke: (_context, _mode, options) => {
        markStarted?.();
        return new Promise((_resolve, reject) => {
          options.abortSignal?.addEventListener(
            "abort",
            () => reject(new Error("adapter aborted")),
            { once: true },
          );
        });
      },
    };
    const companion = new Orchestrator(
      storeFor(session("OLLAMA")),
      () => adapter,
    );
    const turn = companion.send(
      "session-1",
      "project-1",
      { sessionId: "session-1", text: "wait" },
      settings(),
      events(),
    );
    await started;
    expect(companion.cancel("session-1")).toBe(true);
    await expect(turn).rejects.toThrow("Cancelled");
  });
});
