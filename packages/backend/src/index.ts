import { createHash, randomBytes } from "crypto";

import type { DefineAPI, DefineEvents, SDK } from "caido:plugin";

import { executeAction } from "./actionExecutor";
import {
  ACTION_DESCRIPTORS,
  createActionRequest,
  generateApprovalToken,
  validateActionInput,
  verifyApproval,
} from "./actions";
import { ClaudeAdapter } from "./adapters/claude";
import { CodexAdapter } from "./adapters/codex";
import { OllamaAdapter } from "./adapters/ollama";
import { QwenAdapter } from "./adapters/qwen";
import type { ProviderAdapter } from "./adapters/types";
import { parseAnalysisOutput } from "./analysis";
import {
  listBrainSkills,
  getBrainSkill as loadBrainSkill,
  resolveBrainSkill,
} from "./brain";
import { Orchestrator } from "./orchestrator";
import { Redactor } from "./redactor";
import { CompanionStore, DEFAULT_SETTINGS } from "./store";
import type {
  ActionApproval,
  ActionName,
  ActionRequest,
  AuditEntry,
  AuditQuery,
  BrainCatalog,
  BrainSkillDetail,
  ChatMessage,
  CompanionSettings,
  CreateSessionInput,
  OutboundPreview,
  Page,
  PreviewOutboundInput,
  ProviderCapabilities,
  ProviderHealth,
  ProviderId,
  QueuedCaidoContext,
  RedactionCounts,
  RedactionSummary,
  SendMessageInput,
  SessionDetail,
  SessionSummary,
  TaskMode,
  TestProviderInput,
  TestProviderResult,
  TurnDelta,
  TurnStatus,
} from "./types";

const store = new CompanionStore();
let orchestrator: Orchestrator | undefined;
const previewTokens = new Map<
  string,
  { fingerprint: string; expiresAt: number }
>();

const getCapabilities = async (
  settings: CompanionSettings,
): Promise<ProviderCapabilities> => {
  const adapters: ProviderAdapter[] = [
    new OllamaAdapter({
      host: settings.ollamaHost,
      model: settings.ollamaModel,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
    }),
    new CodexAdapter({
      executable: settings.codexExecutable,
      timeoutSeconds: settings.codexTimeoutSeconds,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
      defaultModel: settings.codexModel,
    }),
    new QwenAdapter({
      executable: settings.qwenExecutable,
      timeoutSeconds: settings.qwenTimeoutSeconds,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
      defaultModel: settings.qwenModel,
    }),
    new ClaudeAdapter({
      executable: settings.claudeExecutable,
      timeoutSeconds: settings.claudeTimeoutSeconds,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
      defaultModel: settings.claudeModel,
    }),
  ];
  const healths = await Promise.all(
    adapters.map((adapter) => adapter.health()),
  );
  return {
    providers: healths,
    defaultProvider: settings.defaultProvider,
  };
};

const listSessions = async (
  _sdk: SDK<API, BackendEvents>,
  projectId: string,
  query: { offset: number; limit: number; search: string },
): Promise<Page<SessionSummary>> => {
  return store.listSessions(projectId, query);
};

const createSession = async (
  _sdk: SDK<API, BackendEvents>,
  projectId: string,
  input: CreateSessionInput,
): Promise<SessionSummary> => {
  const created = await store.createSession(projectId, input);
  await store
    .appendAudit(projectId, created.id, "session.create", {
      title: input.title,
      provider: input.provider,
      mode: input.taskMode,
    })
    .catch(() => undefined);
  return created;
};

const cloneSession = async (
  _sdk: SDK<API, BackendEvents>,
  projectId: string,
  sourceId: string,
): Promise<SessionSummary | undefined> => {
  const detail = await store.getSessionDetail(sourceId);
  if (detail === undefined || detail.session.projectId !== projectId) {
    return undefined;
  }
  const clone = await store.createSession(projectId, {
    title: `${detail.session.title} (copy)`,
    taskMode: detail.session.taskMode,
    provider: detail.session.provider,
    language: detail.session.language,
    model: detail.session.model,
  });
  for (const message of detail.messages) {
    await store
      .appendMessage(clone.id, {
        sessionId: clone.id,
        role: message.role,
        kind: message.kind,
        content: message.content,
        createdAt: message.createdAt,
        metadata: message.metadata,
      })
      .catch(() => undefined);
  }
  for (const attachment of detail.attachments) {
    await store.appendAttachment(clone.id, {
      kind: attachment.kind,
      requestId: attachment.requestId,
      responseId: attachment.responseId,
      method: attachment.method,
      url: attachment.url,
      status: attachment.status,
      contentType: attachment.contentType,
      byteLength: attachment.byteLength,
      redactedByteLength: attachment.redactedByteLength,
      redactedPreview: attachment.redactedPreview,
      redactionSummary: attachment.redactionSummary,
    });
  }
  return clone;
};

const deleteSession = async (
  _sdk: SDK<API, BackendEvents>,
  sessionId: string,
): Promise<void> => store.deleteSession(sessionId);

const renameSession = async (
  _sdk: SDK<API, BackendEvents>,
  sessionId: string,
  title: string,
): Promise<SessionSummary | undefined> => store.renameSession(sessionId, title);

const switchSessionProvider = async (
  _sdk: SDK<API, BackendEvents>,
  sessionId: string,
  provider: ProviderId,
  model: string | undefined,
  taskMode: TaskMode | undefined,
): Promise<SessionSummary | undefined> =>
  store.switchProvider(sessionId, provider, model, taskMode);

const getSession = async (
  _sdk: SDK<API, BackendEvents>,
  sessionId: string,
): Promise<SessionDetail | undefined> => {
  const detail = await store.getSessionDetail(sessionId);
  if (detail === undefined) return undefined;
  return {
    ...detail,
    messages: detail.messages.map((message) => {
      const finding = message.metadata?.finding;
      if (finding?.raw === undefined || message.role !== "assistant")
        return message;
      const reparsed = parseAnalysisOutput(
        finding.raw,
        message.metadata?.taskMode ?? finding.taskMode,
      ).analysis;
      return reparsed === undefined
        ? message
        : {
            ...message,
            metadata: { ...message.metadata, finding: reparsed },
          };
    }),
  };
};

const getSettings = async (
  _sdk: SDK<API, BackendEvents>,
): Promise<CompanionSettings> => store.getSettings();

const listBrainCatalog = async (
  _sdk: SDK<API, BackendEvents>,
): Promise<BrainCatalog> => {
  const settings = await store.getSettings();
  return listBrainSkills(settings.claudeBrainPath);
};

const getBrainSkill = async (
  _sdk: SDK<API, BackendEvents>,
  id: string,
): Promise<BrainSkillDetail | undefined> => {
  const settings = await store.getSettings();
  return loadBrainSkill(settings.claudeBrainPath, id);
};

const saveSettings = async (
  _sdk: SDK<API, BackendEvents>,
  settings: CompanionSettings,
): Promise<CompanionSettings> => {
  const normalized = await store.saveSettings(settings);
  await getCapabilities(normalized).catch(() => undefined);
  return normalized;
};

const sendMessage = async (
  sdk: SDK<API, BackendEvents>,
  projectId: string,
  input: SendMessageInput,
): Promise<ChatMessage> => {
  if (orchestrator === undefined) {
    throw new Error("Orchestrator is not initialized");
  }
  const session = await requireProjectSession(projectId, input.sessionId);
  const settings = await store.getSettings();
  if (
    isCloudProvider(session.provider) &&
    settings.requireCloudPreview &&
    input.previewConfirmed !== true &&
    !consumePreviewToken(input, session.provider)
  ) {
    throw new Error(
      "This cloud payload has not been previewed, or its preview expired. Preview it again before sending.",
    );
  }
  const userMessage = await store.appendMessage(input.sessionId, {
    sessionId: input.sessionId,
    role: "user",
    kind:
      input.attachments !== undefined && input.attachments.length > 0
        ? "TEXT"
        : "TEXT",
    content: input.text,
    metadata:
      input.taskMode !== undefined ? { taskMode: input.taskMode } : undefined,
  });
  await store
    .appendAudit(projectId, input.sessionId, "turn.start", {
      provider: session.provider,
      mode: input.taskMode ?? session.taskMode,
      attachmentCount: input.attachments?.length ?? 0,
      brainSkill: input.brainSkillId ?? "NONE",
    })
    .catch(() => undefined);
  try {
    const result = await orchestrator.send(
      input.sessionId,
      projectId,
      input,
      settings,
      {
        onStatus: (status) => emitTurnStatus(sdk, status),
        onDelta: (delta) => emitTurnDelta(sdk, input.sessionId, delta),
      },
    );
    const updated = await store.getSessionSummary(input.sessionId);
    if (updated !== undefined) emitSessionUpdated(sdk, updated);
    return result;
  } catch (error) {
    await store
      .appendAudit(projectId, input.sessionId, "turn.error", {
        error: safeMessage(error),
      })
      .catch(() => undefined);
    void userMessage;
    throw error;
  }
};

const cancelTurn = (
  _sdk: SDK<API, BackendEvents>,
  sessionId: string,
): Promise<boolean> => {
  return Promise.resolve(orchestrator?.cancel(sessionId) ?? false);
};

const cancelAllTurns = (_sdk: SDK<API, BackendEvents>): Promise<void> => {
  orchestrator?.cancelAll();
  return Promise.resolve();
};

const previewOutbound = async (
  _sdk: SDK<API, BackendEvents>,
  input: PreviewOutboundInput,
): Promise<OutboundPreview> => {
  const settings = await store.getSettings();
  const mode =
    isCloudProvider(input.provider) && settings.requireCloudPreview
      ? "full"
      : settingsRedactionMode(settings);
  const redactor = new Redactor({
    mode,
    maskUuids: false,
    customSecretPatterns: [],
    allowHeaderNames: [],
    allowKeyNames: [],
  });
  const promptRedact = redactor.redactFreeText(input.text);
  const brainSkill = await resolveBrainSkill(
    settings.claudeBrainPath,
    input.brainSkillId,
    [
      input.text,
      ...(input.attachments ?? []).map((entry) => entry.raw.slice(0, 4_000)),
    ]
      .join("\n")
      .slice(0, 64_000),
  );
  const attachments = (input.attachments ?? []).map((entry) => {
    const redacted = redactor.redactHttpMessage(entry.raw);
    return {
      kind: entry.kind,
      requestId: entry.requestId,
      redactedRaw: redacted.value,
      redaction: summarizeRedactions(redacted.redactions),
      removedHeaderNames: redacted.redactedHeaderNames,
    };
  });
  const totalBytes =
    Buffer.byteLength(promptRedact.value, "utf8") +
    (brainSkill?.instructionBytes ?? 0) +
    attachments.reduce(
      (sum, attachment) =>
        sum + Buffer.byteLength(attachment.redactedRaw, "utf8"),
      0,
    );
  return {
    promptRedacted: promptRedact.value,
    attachments,
    estimatedBytes: totalBytes,
    provider: input.provider,
    cloudOnly: isCloudProvider(input.provider),
    brainSkill:
      brainSkill === undefined
        ? undefined
        : {
            id: brainSkill.id,
            name: brainSkill.name,
            description: brainSkill.description,
            category: brainSkill.category,
            instructionBytes: brainSkill.instructionBytes,
          },
    previewToken:
      isCloudProvider(input.provider) && settings.requireCloudPreview
        ? issuePreviewToken(input)
        : undefined,
  };
};

const testProvider = async (
  _sdk: SDK<API, BackendEvents>,
  input: TestProviderInput,
): Promise<TestProviderResult> => {
  const settings = await store.getSettings();
  const start = Date.now();
  const adapter: ProviderAdapter | undefined =
    input.provider === "OLLAMA"
      ? new OllamaAdapter({
          host: settings.ollamaHost,
          model: settings.ollamaModel,
          maxInputBytes: settings.maxInputBytes,
          maxOutputBytes: settings.maxOutputBytes,
        })
      : input.provider === "CODEX"
        ? new CodexAdapter({
            executable: input.executable ?? settings.codexExecutable,
            timeoutSeconds: settings.codexTimeoutSeconds,
            maxInputBytes: settings.maxInputBytes,
            maxOutputBytes: settings.maxOutputBytes,
            defaultModel: settings.codexModel,
          })
        : input.provider === "QWEN"
          ? new QwenAdapter({
              executable: input.executable ?? settings.qwenExecutable,
              timeoutSeconds: settings.qwenTimeoutSeconds,
              maxInputBytes: settings.maxInputBytes,
              maxOutputBytes: settings.maxOutputBytes,
              defaultModel: settings.qwenModel,
            })
          : input.provider === "CLAUDE"
            ? new ClaudeAdapter({
                executable: input.executable ?? settings.claudeExecutable,
                timeoutSeconds: settings.claudeTimeoutSeconds,
                maxInputBytes: settings.maxInputBytes,
                maxOutputBytes: settings.maxOutputBytes,
                defaultModel: settings.claudeModel,
              })
            : undefined;
  if (adapter === undefined) {
    return {
      provider: input.provider,
      available: false,
      reason: "Unknown provider",
      durationMs: Date.now() - start,
    };
  }
  const health = await adapter.health();
  return {
    provider: input.provider,
    available: health.available,
    executable: health.executable,
    version: health.version,
    models: health.models,
    reason: health.reason,
    durationMs: Date.now() - start,
  };
};

const describeActions = (
  _sdk: SDK<API, BackendEvents>,
): Promise<
  Array<{
    name: ActionName;
    label: string;
    description: string;
    risk: "low" | "medium" | "high";
    requiresApproval: boolean;
  }>
> => {
  return Promise.resolve(
    Object.values(ACTION_DESCRIPTORS).map((descriptor) => ({
      name: descriptor.name,
      label: descriptor.label,
      description: descriptor.description,
      risk: descriptor.risk,
      requiresApproval: descriptor.requiresApproval,
    })),
  );
};

const requestAction = async (
  sdk: SDK<API, BackendEvents>,
  projectId: string,
  sessionId: string,
  name: ActionName,
  input: Record<string, unknown>,
  provider: ProviderId | undefined,
): Promise<ActionRequest> => {
  const session = await requireProjectSession(projectId, sessionId);
  const validation = validateActionInput(name, input);
  if (validation.kind === "Error") {
    throw new Error(validation.error);
  }
  const usedProvider: ProviderId = provider ?? session.provider;
  let request = createActionRequest({
    id: generateId("act"),
    sessionId,
    name,
    input: validation.value,
    provider: usedProvider,
    cloudOnly: isCloudProvider(usedProvider),
    expiresInSeconds: 300,
  });
  const settings = await store.getSettings();
  if (
    request.status === "PENDING" &&
    !settings.requireActionApproval &&
    ACTION_DESCRIPTORS[name].risk !== "high"
  ) {
    request = { ...request, status: "APPROVED", approvalToken: undefined };
  }
  await store.storeAction(sessionId, request);
  await store
    .appendAudit(projectId, sessionId, "action.request", {
      name,
      summary: request.summary,
      risk: ACTION_DESCRIPTORS[name].risk,
    })
    .catch(() => undefined);
  return request.status === "APPROVED"
    ? executeStoredAction(sdk, projectId, request)
    : request;
};

const approveAction = async (
  sdk: SDK<API, BackendEvents>,
  projectId: string,
  actionId: string,
  approval: ActionApproval,
): Promise<ActionRequest> => {
  const request = await store.getAction(actionId);
  if (request === undefined) throw new Error("Action no longer exists");
  await requireProjectSession(projectId, request.sessionId);
  const result = verifyApproval(request, approval);
  if (!result.ok) throw new Error(result.error);
  const updated = await store.updateAction(actionId, {
    status: "APPROVED",
    approvalToken: undefined,
    resolvedAt: new Date().toISOString(),
  });
  await store
    .appendAudit(projectId, request.sessionId, "action.approve", {
      id: actionId,
      name: request.name,
    })
    .catch(() => undefined);
  if (updated === undefined) throw new Error("Action no longer exists");
  return executeStoredAction(sdk, projectId, updated);
};

const denyAction = async (
  _sdk: SDK<API, BackendEvents>,
  projectId: string,
  actionId: string,
  reason: string,
): Promise<ActionRequest | undefined> => {
  const request = await store.getAction(actionId);
  if (request === undefined) return undefined;
  await requireProjectSession(projectId, request.sessionId);
  const updated = await store.updateAction(actionId, {
    status: "DENIED",
    resolvedAt: new Date().toISOString(),
    error: reason,
  });
  await store
    .appendAudit(projectId, request.sessionId, "action.deny", {
      id: actionId,
      reason,
    })
    .catch(() => undefined);
  return updated;
};

const listAudit = async (
  _sdk: SDK<API, BackendEvents>,
  projectId: string,
  query: AuditQuery,
): Promise<Page<AuditEntry>> => store.listAudit(projectId, query);

const listCapabilities = async (
  _sdk: SDK<API, BackendEvents>,
): Promise<ProviderCapabilities> => {
  const settings = await store.getSettings();
  return getCapabilities(settings);
};

const getCurrentProjectId = async (
  sdk: SDK<API, BackendEvents>,
): Promise<string | undefined> => {
  return (await sdk.projects.getCurrent())?.getId();
};

const selectRequests = async (
  sdk: SDK<API, BackendEvents>,
  requestIds: string[],
  source: QueuedCaidoContext["source"],
): Promise<number> => {
  const attachments: QueuedCaidoContext["attachments"] = [];
  for (const requestId of requestIds.slice(0, 10)) {
    const pair = await sdk.requests.get(requestId);
    if (pair === undefined) continue;
    attachments.push({
      kind: "REQUEST",
      requestId,
      raw: pair.request.getRaw().toText(),
    });
    if (pair.response !== undefined)
      attachments.push({
        kind: "RESPONSE",
        requestId,
        raw: pair.response.getRaw().toText(),
      });
  }
  if (attachments.length === 0)
    throw new Error("The selected Caido request could not be loaded");
  emitQueuedContext(sdk, { id: generateId("ctx"), attachments, source });
  return attachments.length;
};

const selectRaw = (
  sdk: SDK<API, BackendEvents>,
  raw: string,
  source: QueuedCaidoContext["source"],
): Promise<number> => {
  if (raw.length === 0 || raw.length > 8 * 1024 * 1024)
    throw new Error("Selected request is empty or too large");
  emitQueuedContext(sdk, {
    id: generateId("ctx"),
    attachments: [{ kind: "REQUEST", requestId: `draft-${Date.now()}`, raw }],
    source,
  });
  return Promise.resolve(1);
};

export type API = DefineAPI<{
  listSessions: typeof listSessions;
  createSession: typeof createSession;
  cloneSession: typeof cloneSession;
  deleteSession: typeof deleteSession;
  renameSession: typeof renameSession;
  switchSessionProvider: typeof switchSessionProvider;
  getSession: typeof getSession;
  getSettings: typeof getSettings;
  listBrainCatalog: typeof listBrainCatalog;
  getBrainSkill: typeof getBrainSkill;
  saveSettings: typeof saveSettings;
  sendMessage: typeof sendMessage;
  cancelTurn: typeof cancelTurn;
  cancelAllTurns: typeof cancelAllTurns;
  previewOutbound: typeof previewOutbound;
  testProvider: typeof testProvider;
  describeActions: typeof describeActions;
  requestAction: typeof requestAction;
  approveAction: typeof approveAction;
  denyAction: typeof denyAction;
  listAudit: typeof listAudit;
  listCapabilities: typeof listCapabilities;
  getCurrentProjectId: typeof getCurrentProjectId;
  selectRequests: typeof selectRequests;
  selectRaw: typeof selectRaw;
}>;

export type BackendEvents = DefineEvents<{
  "turn.status": (status: TurnStatus) => void;
  "turn.delta": (delta: TurnDelta) => void;
  "session.updated": (summary: SessionSummary) => void;
  "context.queued": (context: QueuedCaidoContext) => void;
}>;

export async function init(sdk: SDK<API, BackendEvents>): Promise<void> {
  await store.initialize(sdk);
  orchestrator = new Orchestrator(store, makeAdapter);
  type RpcHandler = (...args: never[]) => unknown;
  const r = (name: string, fn: RpcHandler) =>
    (sdk.api.register as unknown as (name: string, fn: RpcHandler) => void)(
      name,
      fn,
    );
  r("listSessions", listSessions);
  r("createSession", createSession);
  r("cloneSession", cloneSession);
  r("deleteSession", deleteSession);
  r("renameSession", renameSession);
  r("switchSessionProvider", switchSessionProvider);
  r("getSession", getSession);
  r("getSettings", getSettings);
  r("listBrainCatalog", listBrainCatalog);
  r("getBrainSkill", getBrainSkill);
  r("saveSettings", saveSettings);
  r("sendMessage", sendMessage);
  r("cancelTurn", cancelTurn);
  r("cancelAllTurns", cancelAllTurns);
  r("previewOutbound", previewOutbound);
  r("testProvider", testProvider);
  r("describeActions", describeActions);
  r("requestAction", requestAction);
  r("approveAction", approveAction);
  r("denyAction", denyAction);
  r("listAudit", listAudit);
  r("listCapabilities", listCapabilities);
  r("getCurrentProjectId", getCurrentProjectId);
  r("selectRequests", selectRequests);
  r("selectRaw", selectRaw);
  try {
    const settings = await store.getSettings();
    const capabilities = await getCapabilities(settings);
    sdk.console.log(
      `[ai-companion] providers: ${capabilities.providers
        .map(
          (p: ProviderHealth) =>
            `${p.provider}=${p.available ? "ready" : "unavailable"}`,
        )
        .join(", ")}`,
    );
  } catch (error) {
    sdk.console.error(
      `[ai-companion] provider probe failed: ${safeMessage(error)}`,
    );
  }
}

function emitTurnStatus(
  sdk: SDK<API, BackendEvents>,
  status: TurnStatus,
): void {
  sdk.console.log(
    `[ai-companion] turn ${status.sessionId.slice(0, 8)}: ${status.phase}${status.message ? ` — ${status.message}` : ""}`,
  );
  (sdk.api.send as (event: string, ...args: unknown[]) => void)(
    "turn.status",
    status,
  );
}

function emitTurnDelta(
  sdk: SDK<API, BackendEvents>,
  sessionId: string,
  text: string,
): void {
  (sdk.api.send as (event: string, ...args: unknown[]) => void)("turn.delta", {
    sessionId,
    text,
  });
}

function emitSessionUpdated(
  sdk: SDK<API, BackendEvents>,
  summary: SessionSummary,
): void {
  (sdk.api.send as (event: string, ...args: unknown[]) => void)(
    "session.updated",
    summary,
  );
}

function emitQueuedContext(
  sdk: SDK<API, BackendEvents>,
  context: QueuedCaidoContext,
): void {
  (sdk.api.send as (event: string, ...args: unknown[]) => void)(
    "context.queued",
    context,
  );
}

function makeAdapter(
  provider: ProviderId,
  settings: CompanionSettings = DEFAULT_SETTINGS,
  model?: string,
): ProviderAdapter | undefined {
  if (provider === "OLLAMA") {
    return new OllamaAdapter({
      host: settings.ollamaHost,
      model: model ?? settings.ollamaModel,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
    });
  }
  if (provider === "CODEX") {
    return new CodexAdapter({
      executable: settings.codexExecutable,
      timeoutSeconds: settings.codexTimeoutSeconds,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
      defaultModel: model ?? settings.codexModel,
    });
  }
  if (provider === "QWEN") {
    return new QwenAdapter({
      executable: settings.qwenExecutable,
      timeoutSeconds: settings.qwenTimeoutSeconds,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
      defaultModel: model ?? settings.qwenModel,
    });
  }
  if (provider === "CLAUDE") {
    return new ClaudeAdapter({
      executable: settings.claudeExecutable,
      timeoutSeconds: settings.claudeTimeoutSeconds,
      maxInputBytes: settings.maxInputBytes,
      maxOutputBytes: settings.maxOutputBytes,
      defaultModel: model ?? settings.claudeModel,
    });
  }
  return undefined;
}

function isCloudProvider(provider: ProviderId): boolean {
  return provider === "CODEX" || provider === "QWEN" || provider === "CLAUDE";
}

function settingsRedactionMode(
  settings: CompanionSettings,
): "off" | "full" | "headers-only" {
  if (
    !settings.redactHeaders &&
    !settings.redactCookies &&
    !settings.redactQuery &&
    !settings.redactJson
  ) {
    return "off";
  }
  if (
    settings.redactHeaders &&
    settings.redactJson &&
    (settings.redactCookies || settings.redactQuery)
  ) {
    return "full";
  }
  return "headers-only";
}

async function requireProjectSession(
  projectId: string,
  sessionId: string,
): Promise<SessionSummary> {
  const session = await store.getSessionSummary(sessionId);
  if (session === undefined || session.projectId !== projectId) {
    throw new Error("Session not found in the active project");
  }
  return session;
}

async function executeStoredAction(
  sdk: SDK<API, BackendEvents>,
  projectId: string,
  request: ActionRequest,
): Promise<ActionRequest> {
  try {
    const output = await executeAction(sdk, request);
    const executed = await store.updateAction(request.id, {
      status: "EXECUTED",
      output,
      error: undefined,
      resolvedAt: new Date().toISOString(),
    });
    await store
      .appendAudit(projectId, request.sessionId, "action.execute", {
        id: request.id,
        name: request.name,
      })
      .catch(() => undefined);
    if (executed === undefined) throw new Error("Action no longer exists");
    return executed;
  } catch (error) {
    const message = safeMessage(error);
    const failed = await store.updateAction(request.id, {
      status: "FAILED",
      error: message,
      resolvedAt: new Date().toISOString(),
    });
    await store
      .appendAudit(projectId, request.sessionId, "action.fail", {
        id: request.id,
        name: request.name,
        error: message,
      })
      .catch(() => undefined);
    if (failed === undefined) throw error;
    return failed;
  }
}

function safeMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

function issuePreviewToken(input: PreviewOutboundInput): string {
  prunePreviewTokens();
  const token = randomBytes(24)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  previewTokens.set(token, {
    fingerprint: previewFingerprint(
      input.provider,
      input.text,
      input.attachments,
    ),
    expiresAt: Date.now() + 5 * 60_000,
  });
  return token;
}

function consumePreviewToken(
  input: SendMessageInput,
  provider: ProviderId,
): boolean {
  const token = input.previewToken;
  if (token === undefined) return false;
  const preview = previewTokens.get(token);
  previewTokens.delete(token);
  if (preview === undefined || preview.expiresAt < Date.now()) return false;
  return (
    preview.fingerprint ===
    previewFingerprint(provider, input.text, input.attachments)
  );
}

function previewFingerprint(
  provider: ProviderId,
  text: string,
  attachments: SendMessageInput["attachments"],
): string {
  return createHash("sha256")
    .update(JSON.stringify({ provider, text, attachments: attachments ?? [] }))
    .digest("hex");
}

function prunePreviewTokens(): void {
  const now = Date.now();
  for (const [token, preview] of previewTokens) {
    if (preview.expiresAt < now) previewTokens.delete(token);
  }
  while (previewTokens.size > 1_000) {
    const oldest = previewTokens.keys().next().value;
    if (oldest === undefined) break;
    previewTokens.delete(oldest);
  }
}

function summarizeRedactions(
  entries: ReadonlyArray<{ kind: string; placeholder: string }>,
): RedactionSummary {
  const summary: RedactionSummary = {
    total: 0,
    counts: {
      authorization: 0,
      cookie: 0,
      apiKey: 0,
      jwt: 0,
      password: 0,
      token: 0,
      secret: 0,
    },
    placeholders: [],
  };
  for (const entry of entries) {
    summary.total += 1;
    summary.placeholders.push(entry.placeholder);
    const category = redactionCategory(entry.kind);
    summary.counts[category] += 1;
  }
  return summary;
}

function redactionCategory(kind: string): keyof RedactionCounts {
  if (kind.includes("authorization") || kind.includes("auth")) {
    return "authorization";
  }
  if (kind.includes("cookie")) return "cookie";
  if (kind.includes("api-key")) return "apiKey";
  if (kind.includes("jwt") || kind.includes("bearer")) return "jwt";
  if (kind.includes("password")) return "password";
  if (kind.includes("token")) return "token";
  return "secret";
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

// Mark a few symbols as referenced so knip doesn't flag unused imports.
void generateApprovalToken;
