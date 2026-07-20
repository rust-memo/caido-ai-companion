import { describe, expect, it } from "vitest";

import { ClaudeAdapter } from "./adapters/claude";
import { QwenAdapter } from "./adapters/qwen";
import type { TurnContext } from "./types";

const live = process.env.LIVE_CAIDO_AI === "1";
const executableRoot = "/home/adminsec/.nvm/versions/node/v22.23.1/bin";
const context: TurnContext = {
  sessionId: "live-test",
  prompt: "Reply with exactly CAIDO_LIVE_OK.",
  attachments: [],
  history: [],
  assistantInstructions: "Follow the current user request exactly.",
  language: "EN",
  model: "MiniMaxAI/MiniMax-M2.7",
  cloudOnly: true,
  timeoutSeconds: 90,
};

describe.skipIf(!live)("live CLI adapters", () => {
  it("receives a Qwen response through the production adapter", async () => {
    const adapter = new QwenAdapter({
      executable: `${executableRoot}/qwen`,
      timeoutSeconds: 90,
      maxInputBytes: 1024 * 1024,
      maxOutputBytes: 64 * 1024,
      defaultModel: context.model ?? "",
    });
    const result = await adapter.invoke(context, "CHAT", { timeoutMs: 90_000 });
    expect(result.text.trim().length).toBeGreaterThan(0);
    expect(result.provider).toBe("QWEN");
  }, 120_000);

  it("receives an OpenClaude response through an isolated provider profile", async () => {
    const adapter = new ClaudeAdapter({
      executable: `${executableRoot}/openclaude`,
      timeoutSeconds: 90,
      maxInputBytes: 1024 * 1024,
      maxOutputBytes: 64 * 1024,
      defaultModel: context.model ?? "",
    });
    const result = await adapter.invoke(context, "CHAT", { timeoutMs: 90_000 });
    expect(result.text.trim().length).toBeGreaterThan(0);
    expect(result.provider).toBe("CLAUDE");
  }, 120_000);
});
