import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { homedir, tmpdir } from "os";
import { join } from "path";

import type {
  ProviderHealth,
  ProviderId,
  ProviderModelOption,
  TaskMode,
  TurnContext,
} from "../types";

import {
  probeVersion,
  PROVIDER_DEFAULTS,
  resolveExecutable,
  spawnProcess,
} from "./transport";
import type { AdapterOptions, AdapterResult, ProviderAdapter } from "./types";

type ClaudeSettings = {
  executable: string;
  timeoutSeconds: number;
  maxInputBytes: number;
  maxOutputBytes: number;
  defaultModel: string;
};
export type OpenClaudeProfile = {
  id: string;
  name: string;
  provider: string;
  baseUrl: string;
  apiKey: string;
  models: string[];
};

export class ClaudeAdapter implements ProviderAdapter {
  public readonly id: ProviderId = "CLAUDE";
  constructor(private readonly settings: ClaudeSettings) {}

  async health(): Promise<ProviderHealth> {
    const executable = await resolveExecutable(this.settings.executable);
    const defaults = PROVIDER_DEFAULTS.CLAUDE;
    const profiles = await listOpenClaudeProfiles();
    const options: ProviderModelOption[] = profiles.flatMap((profile) =>
      profile.models.map((model) => ({
        value: model,
        label: `${model} — ${profile.name}`,
        profile: profile.name,
      })),
    );
    const models = uniqueModels([
      this.settings.defaultModel,
      ...options.map((entry) => entry.value),
    ]);
    if (executable === undefined)
      return health(
        false,
        defaults,
        this.settings,
        models,
        options,
        undefined,
        undefined,
        `OpenClaude CLI not found at ${this.settings.executable || "openclaude"}`,
      );
    const version = await probeVersion(executable, 6_000);
    if (version === undefined)
      return health(
        false,
        defaults,
        this.settings,
        models,
        options,
        executable,
        undefined,
        "Unable to run OpenClaude with Node 22",
      );
    return health(
      true,
      defaults,
      this.settings,
      models,
      options,
      executable,
      version,
    );
  }

  async invoke(
    context: TurnContext,
    mode: TaskMode,
    options: AdapterOptions,
  ): Promise<AdapterResult> {
    const started = Date.now();
    const executable =
      (await resolveExecutable(this.settings.executable)) ??
      this.settings.executable;
    const model = context.model ?? this.settings.defaultModel;
    const profiles = await listOpenClaudeProfiles();
    const profile = pickProfile(profiles, model);
    if (profile === undefined)
      throw new Error(
        `No OpenClaude provider profile contains model ${model}. Check ~/.openclaude/settings.json.`,
      );
    const provider = normalizeProvider(profile.provider);
    const sandbox = await mkdtemp(join(tmpdir(), "caido-openclaude-"));
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? this.settings.timeoutSeconds * 1_000;
    const timer = setTimeout(() => controller.abort("timeout"), timeoutMs);
    const abortFromParent = (): void => controller.abort("user-cancel");
    options.abortSignal?.addEventListener("abort", abortFromParent, {
      once: true,
    });
    const providerEnvPath = join(sandbox, "provider.env");
    const providerEnv = profileEnvironment(profile, provider, model);
    const args = [
      "--bare",
      "--provider-env-file",
      providerEnvPath,
      "--provider",
      provider,
      "-p",
      "",
      "--input-format",
      "text",
      "--output-format",
      "json",
      "--permission-mode",
      "plan",
      "--no-session-persistence",
      "--no-chrome",
      "--disable-slash-commands",
      "--tools",
      "",
      "--model",
      model,
    ];
    try {
      await writeFile(providerEnvPath, serializeEnvironment(providerEnv), {
        mode: 0o600,
      });
      const handle = spawnProcess(executable, args, {
        cwd: sandbox,
        stdinPayload: buildClaudeStdin(context, mode),
        abortSignal: controller.signal,
      });
      const { stdout, stderr } = await handle.promise;
      const parsed = parseClaudeOutput(stdout);
      if (parsed.text.trim().length === 0) {
        const detail = tail(stderr.trim(), 1_000);
        throw new Error(
          detail
            ? `OpenClaude returned no response: ${detail}`
            : "OpenClaude returned no response. Check the selected provider profile.",
        );
      }
      return {
        provider: this.id,
        model: parsed.model || model,
        text: truncateUtf8(parsed.text, this.settings.maxOutputBytes),
        durationMs: Date.now() - started,
        tokenEstimate: parsed.tokens,
        structured: {
          response: parsed.raw,
          profile: profile.name,
          stderr: tail(stderr, 1_000),
        },
      };
    } finally {
      clearTimeout(timer);
      options.abortSignal?.removeEventListener("abort", abortFromParent);
      void rm(sandbox, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function serializeEnvironment(environment: NodeJS.ProcessEnv): string {
  return Object.entries(environment)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join("\n");
}

function health(
  available: boolean,
  defaults: typeof PROVIDER_DEFAULTS.CLAUDE,
  settings: ClaudeSettings,
  models: string[],
  modelOptions: ProviderModelOption[],
  executable?: string,
  version?: string,
  reason?: string,
): ProviderHealth {
  return {
    provider: "CLAUDE",
    available,
    executable,
    version,
    reason,
    models,
    modelOptions,
    cloudOnly: true,
    defaultTimeoutSeconds: defaults.defaultTimeoutSeconds,
    maxTimeoutSeconds: defaults.maxTimeoutSeconds,
    maxInputBytes: settings.maxInputBytes,
    maxOutputBytes: settings.maxOutputBytes,
  };
}

export async function listOpenClaudeProfiles(): Promise<OpenClaudeProfile[]> {
  try {
    const raw = await readFile(
      join(homedir(), ".openclaude", "settings.json"),
      "utf8",
    );
    return extractOpenClaudeProfiles(
      JSON.parse(raw.toString("utf8")) as unknown,
    );
  } catch {
    return [];
  }
}

export function extractOpenClaudeProfiles(value: unknown): OpenClaudeProfile[] {
  if (value === null || typeof value !== "object") return [];
  const root = value as Record<string, unknown>;
  const profilesValue = root["providerProfiles"];
  if (profilesValue === null || typeof profilesValue !== "object") return [];
  const active =
    typeof root["activeProviderProfileId"] === "string"
      ? root["activeProviderProfileId"]
      : "";
  const entries: Array<[string, unknown]> = Array.isArray(profilesValue)
    ? profilesValue.map((entry, index) => [String(index), entry])
    : Object.entries(profilesValue as Record<string, unknown>);
  const profiles = entries.flatMap(([fallbackId, value]) => {
    if (value === null || typeof value !== "object") return [];
    const entry = value as Record<string, unknown>;
    const id = typeof entry["id"] === "string" ? entry["id"] : fallbackId;
    const models =
      typeof entry["model"] === "string"
        ? entry["model"]
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
        : [];
    if (models.length === 0) return [];
    return [
      {
        id,
        name: typeof entry["name"] === "string" ? entry["name"] : id,
        provider:
          typeof entry["provider"] === "string"
            ? entry["provider"]
            : "anthropic",
        baseUrl: typeof entry["baseUrl"] === "string" ? entry["baseUrl"] : "",
        apiKey: typeof entry["apiKey"] === "string" ? entry["apiKey"] : "",
        models,
      },
    ];
  });
  return profiles.sort(
    (a, b) => Number(b.id === active) - Number(a.id === active),
  );
}

function pickProfile(
  profiles: OpenClaudeProfile[],
  model: string,
): OpenClaudeProfile | undefined {
  const matches = profiles.filter((profile) => profile.models.includes(model));
  return (
    matches.find(
      (profile) => normalizeProvider(profile.provider) === "openai",
    ) ??
    matches[0] ??
    profiles.find(
      (profile) => normalizeProvider(profile.provider) === "openai",
    ) ??
    profiles[0]
  );
}
function normalizeProvider(
  provider: string,
): "openai" | "anthropic" | "gemini" {
  return provider === "openai" || provider === "gemini"
    ? provider
    : "anthropic";
}
function profileEnvironment(
  profile: OpenClaudeProfile,
  provider: string,
  model: string,
): NodeJS.ProcessEnv {
  if (provider === "openai")
    return {
      CLAUDE_CODE_USE_OPENAI: "1",
      OPENAI_API_KEY: profile.apiKey,
      OPENAI_BASE_URL: profile.baseUrl,
      OPENAI_MODEL: model,
    };
  if (provider === "gemini")
    return {
      GEMINI_API_KEY: profile.apiKey,
      GEMINI_BASE_URL: profile.baseUrl,
      GEMINI_MODEL: model,
    };
  return {
    ANTHROPIC_API_KEY: profile.apiKey,
    ANTHROPIC_BASE_URL: profile.baseUrl,
    ANTHROPIC_MODEL: model,
  };
}

export function parseClaudeOutput(stdout: string): {
  text: string;
  model: string;
  tokens: { input: number; output: number };
  raw: unknown;
} {
  const values: unknown[] = [];
  try {
    values.push(JSON.parse(stdout) as unknown);
  } catch {
    for (const line of stdout.split(/\r?\n/)) {
      try {
        values.push(JSON.parse(line) as unknown);
      } catch {
        /* diagnostic */
      }
    }
  }
  let text = "",
    model = "",
    input = 0,
    output = 0;
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value === null || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (typeof record["result"] === "string") text = record["result"];
    if (typeof record["model"] === "string") model = record["model"];
    const usage = record["usage"];
    if (usage !== null && typeof usage === "object") {
      const u = usage as Record<string, unknown>;
      input = Math.max(input, numeric(u["input_tokens"]));
      output = Math.max(output, numeric(u["output_tokens"]));
    }
    Object.values(record).forEach(visit);
  };
  values.forEach(visit);
  return { text, model, tokens: { input, output }, raw: values };
}

function buildClaudeStdin(context: TurnContext, mode: TaskMode): string {
  const sections = [
    context.assistantInstructions,
    `Task mode: ${mode}`,
    "Conversation history:",
    ...context.history.map(
      (message) => `${message.role.toUpperCase()}: ${message.content}`,
    ),
    `CURRENT USER REQUEST:\n${context.prompt}`,
  ];
  for (const attachment of context.attachments)
    sections.push(
      `# Attachment (${attachment.kind}) ${attachment.method} ${attachment.url}`,
      `Status: ${attachment.status} | Content-Type: ${attachment.contentType}`,
      `Headers:\n${attachment.redactedHeaders.map((header) => `  ${header.name}: ${header.value}`).join("\n")}`,
      `Body:\n${attachment.redactedBody}`,
    );
  return sections.join("\n\n");
}
function uniqueModels(models: string[]): string[] {
  return [...new Set(models.map((entry) => entry.trim()).filter(Boolean))];
}
function numeric(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function truncateUtf8(value: string, maxBytes: number): string {
  return Buffer.byteLength(value, "utf8") <= maxBytes
    ? value
    : Buffer.from(value, "utf8").subarray(0, maxBytes).toString("utf8");
}
function tail(value: string, max: number): string {
  return value.length <= max ? value : value.slice(value.length - max);
}
