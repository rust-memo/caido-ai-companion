import { describe, expect, it } from "vitest";

import {
  extractOpenClaudeProfiles,
  parseClaudeOutput,
} from "./adapters/claude";
import { extractModelIds } from "./adapters/codex";
import { extractQwenModels, parseStdout } from "./adapters/qwen";

describe("provider model discovery", () => {
  it("extracts model slugs from the nested Codex debug catalog", () => {
    expect(
      extractModelIds({
        models: [
          { slug: "gpt-5.6-sol", display_name: "Sol" },
          { model: "gpt-5.6-terra" },
        ],
      }),
    ).toEqual(["gpt-5.6-sol", "gpt-5.6-terra"]);
  });

  it("extracts the selected model and provider catalog from Qwen settings", () => {
    expect(
      extractQwenModels({
        model: { name: "qwen3-coder-plus" },
        modelProviders: {
          openai: [{ id: "qwen3.6-plus" }, { id: "qwen3-coder-plus" }],
          anthropic: [{ id: "claude-sonnet" }],
        },
      }),
    ).toEqual(["qwen3-coder-plus", "qwen3.6-plus", "claude-sonnet"]);
  });

  it("extracts model choices from OpenClaude provider profiles without exposing secrets", () => {
    expect(
      extractOpenClaudeProfiles({
        activeProviderProfileId: "p1",
        providerProfiles: {
          p1: {
            name: "Dahl",
            provider: "openai",
            baseUrl: "https://example.test/v1",
            apiKey: "secret",
            model: "MiniMaxAI/MiniMax-M2.7,kimi",
          },
        },
      }),
    ).toEqual([
      {
        id: "p1",
        name: "Dahl",
        provider: "openai",
        baseUrl: "https://example.test/v1",
        apiKey: "secret",
        models: ["MiniMaxAI/MiniMax-M2.7", "kimi"],
      },
    ]);
  });

  it("extracts OpenClaude profiles stored as an array", () => {
    expect(
      extractOpenClaudeProfiles({
        activeProviderProfileId: "provider_dahl_minimax",
        providerProfiles: [
          {
            id: "provider_dahl_minimax",
            name: "Dahl MiniMax",
            provider: "openai",
            baseUrl: "https://example.test/v1",
            apiKey: "secret",
            model: "MiniMaxAI/MiniMax-M2.7",
          },
        ],
      }),
    ).toMatchObject([
      {
        id: "provider_dahl_minimax",
        name: "Dahl MiniMax",
        provider: "openai",
        models: ["MiniMaxAI/MiniMax-M2.7"],
      },
    ]);
  });
});

describe("provider structured output", () => {
  it("parses current Qwen stream-json assistant and result events", () => {
    const output = parseStdout(
      [
        JSON.stringify({
          type: "assistant",
          message: {
            content: [{ type: "text", text: "intermediate" }],
          },
        }),
        JSON.stringify({
          type: "result",
          result: "final answer",
          usage: { input_tokens: 12, output_tokens: 4 },
        }),
      ].join("\r\n"),
    );
    expect(output.text).toBe("final answer");
    expect(output.inputTokens).toBe(12);
    expect(output.outputTokens).toBe(4);
  });

  it("parses Claude Code JSON output", () => {
    const output = parseClaudeOutput(
      JSON.stringify({
        type: "result",
        subtype: "success",
        result: "review complete",
        model: "sonnet",
        usage: { input_tokens: 8, output_tokens: 3 },
      }),
    );
    expect(output.text).toBe("review complete");
    expect(output.model).toBe("sonnet");
    expect(output.tokens).toEqual({ input: 8, output: 3 });
  });
});
