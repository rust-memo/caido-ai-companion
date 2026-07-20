import type {
  ProviderHealth,
  ProviderId,
  TaskMode,
  TurnContext,
} from "../types";

/** Final result returned from a single provider invocation. */
export interface AdapterResult {
  readonly provider: ProviderId;
  readonly model: string;
  readonly text: string;
  readonly structured?: unknown;
  readonly durationMs: number;
  readonly tokenEstimate: { input: number; output: number };
}

export interface AdapterOptions {
  /** Hard timeout in ms. Adapter MUST abort after this. */
  readonly timeoutMs: number;
  /** Extra system instructions appended to provider-specific base instructions. */
  readonly systemHints?: string;
  /** ISO language code to add to system hints. */
  readonly language?: string | undefined;
  /** Cancels the provider immediately when the user cancels the turn. */
  readonly abortSignal?: AbortSignal | undefined;
  /** Sampling temperature requested by the user, when supported. */
  readonly temperature?: number | undefined;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  /** Cheap health probe. */
  health(): Promise<ProviderHealth>;
  /** Run a single prompt and return the result. */
  invoke(
    context: TurnContext,
    mode: TaskMode,
    options: AdapterOptions,
  ): Promise<AdapterResult>;
}

/** Builds the chat prompt array for the provider. */
export interface PromptBuilder {
  build(
    context: TurnContext,
    mode: TaskMode,
    language: string | undefined,
  ): {
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  };
}
