/**
 * Provider identifiers. OLLAMA is the local HTTP server; the other providers
 * are CLIs invoked over stdin/stdout with structured JSON.
 */
export type ProviderId = "OLLAMA" | "CODEX" | "QWEN" | "CLAUDE";

export type TaskMode =
  | "EXPLAIN"
  | "SECURITY_REVIEW"
  | "FALSE_POSITIVE_CHECK"
  | "WHAT_SHOULD_I_TEST"
  | "CHAT";

export type Language = "AUTO" | "EN" | "AR";

export type TurnPhase =
  | "IDLE"
  | "PREPARING"
  | "REDACTING"
  | "GENERATING"
  | "POST_PROCESSING"
  | "COMPLETE"
  | "ERROR"
  | "CANCELLED";

export type TurnStatus = {
  sessionId: string;
  phase: TurnPhase;
  message: string;
  startedAt: string;
  finishedAt?: string;
};

export type TurnDelta = {
  sessionId: string;
  text: string;
};

export type AttachmentKind = "REQUEST" | "RESPONSE";

export type Attachment = {
  id: string;
  sessionId: string;
  kind: AttachmentKind;
  requestId: string;
  responseId: string;
  method: string;
  url: string;
  status: number;
  contentType: string;
  byteLength: number;
  redactedByteLength: number;
  redactedPreview: string;
  redactionSummary: RedactionSummary;
  createdAt: string;
};

export type RedactionCategory =
  | "authorization"
  | "cookie"
  | "apiKey"
  | "jwt"
  | "password"
  | "token"
  | "secret";

export type RedactionCounts = Record<RedactionCategory, number>;

export type RedactionSummary = {
  total: number;
  counts: RedactionCounts;
  placeholders: string[];
};

export type AttachmentInput = {
  kind: AttachmentKind;
  requestId: string;
  raw: string;
};

export type AttachmentPreview = {
  kind: AttachmentKind;
  requestId: string;
  redactedRaw: string;
  redaction: RedactionSummary;
  removedHeaderNames: string[];
};

export type OutboundPreview = {
  promptRedacted: string;
  attachments: AttachmentPreview[];
  estimatedBytes: number;
  provider: ProviderId;
  cloudOnly: boolean;
  brainSkill?: BrainSkillSummary & { instructionBytes: number };
  previewToken?: string;
};

export type ChatMessageRole = "user" | "assistant" | "system";

export type ChatMessageKind = "TEXT" | "FINDING" | "ACTION" | "REDACTION";

export type ChatMessage = {
  id: string;
  sessionId: string;
  role: ChatMessageRole;
  kind: ChatMessageKind;
  content: string;
  createdAt: string;
  metadata?: {
    taskMode?: TaskMode;
    provider?: ProviderId;
    model?: string;
    durationMs?: number;
    redactionSummary?: RedactionSummary;
    actionId?: string;
    finding?: AnalysisResult;
    brainSkill?: BrainSkillSummary;
    language?: Language;
  };
};

export type Verdict =
  | "likely_valid"
  | "likely_vulnerable"
  | "inconclusive"
  | "likely_false_positive"
  | "not_supported"
  | "informational";

export type AnalysisItem = {
  title?: string;
  detail: string;
  source?: string;
  evidenceType?: "direct" | "inferred" | "user_supplied";
  severity?: "info" | "low" | "medium" | "high" | "critical";
};

export type AnalysisExtraSection = {
  id: "other1" | "other2";
  title: string;
  items: AnalysisItem[];
};

export type AnalysisEvidence = {
  supporting: AnalysisItem[];
  contradicting: AnalysisItem[];
  missing: AnalysisItem[];
  manualVerification: AnalysisItem[];
};

export type AnalysisResult = {
  taskMode: TaskMode;
  verdict: Verdict;
  confidence: number;
  source?: "structured" | "markdown" | "fallback";
  summary: string;
  requestPurpose?: string;
  explanation: string;
  evidence: AnalysisEvidence;
  observations?: AnalysisItem[];
  assumptions?: AnalysisItem[];
  reportBack?: AnalysisItem[];
  extraSections?: AnalysisExtraSection[];
  steps?: Array<{
    order: number;
    title: string;
    details: string;
    expectedResults?: string[];
    reportBack?: string[];
    manual: boolean;
  }>;
  followUpQuestions?: string[];
  raw?: string;
};

export type BrainSkillSummary = {
  id: string;
  name: string;
  description: string;
  category: string;
};

export type BrainSkillDetail = BrainSkillSummary & {
  instructions: string;
  instructionBytes: number;
};

export type BrainCatalog = {
  available: boolean;
  root: string;
  skills: BrainSkillSummary[];
  reason?: string;
};

export type ProviderModelOption = {
  value: string;
  label: string;
  profile?: string;
};

export type ActionName =
  | "fetchRequest"
  | "httpqlSearch"
  | "createReplayDraft"
  | "sendRequestInScope"
  | "createFindingDraft";

export type ActionStatus =
  "PENDING" | "APPROVED" | "DENIED" | "EXECUTED" | "FAILED" | "EXPIRED";

export type ActionRequest = {
  id: string;
  sessionId: string;
  name: ActionName;
  input: Record<string, unknown>;
  summary: string;
  impactPreview: string;
  status: ActionStatus;
  approvalToken?: string;
  createdAt: string;
  expiresAt?: string;
  resolvedAt?: string;
  output?: Record<string, unknown>;
  error?: string;
};

export type ActionApproval = {
  actionId: string;
  token: string;
};

export type ProviderHealth = {
  provider: ProviderId;
  available: boolean;
  executable?: string;
  version?: string;
  reason?: string;
  models?: string[];
  modelOptions?: ProviderModelOption[];
  cloudOnly: boolean;
  defaultTimeoutSeconds: number;
  maxTimeoutSeconds: number;
  maxInputBytes: number;
  maxOutputBytes: number;
};

export type ProviderCapabilities = {
  providers: ProviderHealth[];
  defaultProvider: ProviderId;
};

export type SessionSummary = {
  id: string;
  projectId: string;
  title: string;
  taskMode: TaskMode;
  provider: ProviderId;
  model?: string;
  language: Language;
  messageCount: number;
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
};

export type SessionDetail = {
  session: SessionSummary;
  messages: ChatMessage[];
  attachments: Attachment[];
};

/**
 * Redaction tuning knobs shared by the `Redactor` class and the orchestrator.
 * `mode === "off"` is only respected for Ollama traffic and is enforced again
 * at the gateway by the orchestrator.
 */
export type RedactionSettings = {
  mode: "full" | "headers-only" | "off";
  maskUuids: boolean;
  customSecretPatterns: string[];
  allowHeaderNames: string[];
  allowKeyNames: string[];
};

/**
 * Turn-time context that is passed to adapters. It contains the serialized
 * prompt text and a pre-redacted view of every attachment.
 */
export type TurnContext = {
  sessionId: string;
  prompt: string;
  attachments: TurnAttachment[];
  language: Language;
  model?: string;
  cloudOnly: boolean;
  timeoutSeconds: number;
  assistantInstructions: string;
  history: Array<{ role: ChatMessageRole; content: string }>;
};

export type QueuedCaidoContext = {
  id: string;
  attachments: AttachmentInput[];
  source: "RequestRow" | "Request" | "Response";
};

export type TurnAttachment = {
  id: string;
  kind: AttachmentKind;
  url: string;
  method: string;
  status: number;
  contentType: string;
  redactedBody: string;
  redactedHeaders: Array<{ name: string; value: string }>;
  placeholders: string[];
  byteLength: number;
};

/**
 * Settings persisted in the local SQLite store. The shape mirrors the JSON the
 * frontend sends in the `companion.settings.save` RPC.
 */
export type CompanionSettings = {
  defaultProvider: ProviderId;
  defaultModel: string;
  defaultLanguage: Language;
  defaultTimeoutSeconds: number;
  maxOutputBytes: number;
  maxInputBytes: number;
  redactHeaders: boolean;
  redactCookies: boolean;
  redactQuery: boolean;
  redactJson: boolean;
  sanitizeOutput: boolean;
  requireCloudPreview: boolean;
  requireActionApproval: boolean;
  auditLogEnabled: boolean;
  ollamaHost: string;
  ollamaModel: string;
  codexExecutable: string;
  codexModel: string;
  codexTimeoutSeconds: number;
  qwenExecutable: string;
  qwenModel: string;
  qwenTimeoutSeconds: number;
  claudeExecutable: string;
  claudeModel: string;
  claudeTimeoutSeconds: number;
  claudeBrainPath: string;
  assistantInstructions: string;
};

export type AuditEntry = {
  id: string;
  projectId: string;
  sessionId: string;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type AuditQuery = {
  search: string;
  action: string;
  offset: number;
  limit: number;
};

export type CreateSessionInput = {
  title: string;
  taskMode: TaskMode;
  provider: ProviderId;
  language: Language;
  model?: string;
};

export type SendMessageInput = {
  sessionId: string;
  text: string;
  attachments?: AttachmentInput[];
  taskMode?: TaskMode;
  model?: string;
  language?: Language;
  temperature?: number;
  timeoutSeconds?: number;
  previewToken?: string;
  previewConfirmed?: boolean;
  brainSkillId?: string;
};

export type PreviewOutboundInput = {
  provider: ProviderId;
  sessionId: string;
  text: string;
  attachments?: AttachmentInput[];
  brainSkillId?: string;
};

export type TestProviderInput = {
  provider: ProviderId;
  executable?: string;
};

export type TestProviderResult = {
  provider: ProviderId;
  available: boolean;
  executable?: string;
  version?: string;
  models?: string[];
  reason?: string;
  durationMs: number;
};

export type Page<T> = {
  items: T[];
  total: number;
  offset: number;
  limit: number;
};
