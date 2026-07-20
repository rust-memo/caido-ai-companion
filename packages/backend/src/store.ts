import type { SDK } from "caido:plugin";
import type { Database, Parameter } from "sqlite";

import { DEFAULT_ASSISTANT_INSTRUCTIONS } from "./identity";
import type {
  ActionName,
  ActionRequest,
  ActionStatus,
  Attachment,
  AuditEntry,
  AuditQuery,
  ChatMessage,
  ChatMessageKind,
  ChatMessageRole,
  CompanionSettings,
  CreateSessionInput,
  Language,
  Page,
  ProviderId,
  RedactionCounts,
  RedactionSummary,
  SessionDetail,
  SessionSummary,
  TaskMode,
} from "./types";

const QWEN_EXECUTABLE = "/home/adminsec/.nvm/versions/node/v22.23.1/bin/qwen";
const OPENCLAUDE_EXECUTABLE =
  "/home/adminsec/.nvm/versions/node/v22.23.1/bin/openclaude";
const CLAUDE_BRAIN_PATH = "/home/adminsec/Downloads/addon/123/ClaudeBrain";

export const DEFAULT_SETTINGS: CompanionSettings = {
  defaultProvider: "OLLAMA",
  defaultModel: "qwen2.5:7b",
  defaultLanguage: "AUTO",
  defaultTimeoutSeconds: 180,
  maxOutputBytes: 256 * 1024,
  maxInputBytes: 8 * 1024 * 1024,
  redactHeaders: true,
  redactCookies: true,
  redactQuery: true,
  redactJson: true,
  sanitizeOutput: true,
  requireCloudPreview: true,
  requireActionApproval: true,
  auditLogEnabled: true,
  ollamaHost: "http://127.0.0.1:11434",
  ollamaModel: "qwen2.5:7b",
  codexExecutable: "codex",
  codexModel: "",
  codexTimeoutSeconds: 300,
  qwenExecutable: QWEN_EXECUTABLE,
  qwenModel: "MiniMaxAI/MiniMax-M2.7",
  qwenTimeoutSeconds: 300,
  claudeExecutable: OPENCLAUDE_EXECUTABLE,
  claudeModel: "MiniMaxAI/MiniMax-M2.7",
  claudeTimeoutSeconds: 300,
  claudeBrainPath: CLAUDE_BRAIN_PATH,
  assistantInstructions: DEFAULT_ASSISTANT_INSTRUCTIONS,
};

type SessionRow = {
  id: string;
  project_id: string;
  title: string;
  task_mode: TaskMode;
  provider: ProviderId;
  model: string | null;
  language: Language;
  created_at: string;
  updated_at: string;
};

type MessageRow = {
  id: string;
  session_id: string;
  role: ChatMessageRole;
  kind: ChatMessageKind;
  content: string;
  created_at: string;
  metadata_json: string | null;
};

type AttachmentRow = {
  id: string;
  session_id: string;
  kind: "REQUEST" | "RESPONSE";
  request_id: string;
  response_id: string;
  method: string;
  url: string;
  status: number;
  content_type: string;
  byte_length: number;
  redacted_byte_length: number;
  redacted_preview: string;
  redaction_json: string;
  created_at: string;
};

type ActionRow = {
  id: string;
  session_id: string;
  name: string;
  input_json: string;
  summary: string;
  impact_preview: string;
  status: ActionStatus;
  approval_token: string | null;
  created_at: string;
  expires_at: string | null;
  resolved_at: string | null;
  output_json: string | null;
  error: string | null;
};

type AuditRow = {
  id: string;
  project_id: string;
  session_id: string;
  action: string;
  details_json: string;
  created_at: string;
};

/**
 * SQLite-backed store for sessions, messages, attachments, actions, and the
 * audit log. The schema lives in a private namespace so installs cannot
 * collide with another plugin.
 */
export class CompanionStore {
  private database?: Database;

  async initialize(sdk: SDK): Promise<void> {
    if (this.database !== undefined) return;
    const database = await sdk.meta.db();
    this.database = database;
    await database.exec(`
      CREATE TABLE IF NOT EXISTS companion_sessions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        task_mode TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT,
        language TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS companion_sessions_project_updated
        ON companion_sessions(project_id, updated_at DESC);
      CREATE TABLE IF NOT EXISTS companion_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        kind TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        metadata_json TEXT
      );
      CREATE INDEX IF NOT EXISTS companion_messages_session_created
        ON companion_messages(session_id, created_at);
      CREATE TABLE IF NOT EXISTS companion_attachments (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        request_id TEXT NOT NULL,
        response_id TEXT NOT NULL,
        method TEXT NOT NULL,
        url TEXT NOT NULL,
        status INTEGER NOT NULL,
        content_type TEXT NOT NULL,
        byte_length INTEGER NOT NULL,
        redacted_byte_length INTEGER NOT NULL,
        redacted_preview TEXT NOT NULL,
        redaction_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS companion_attachments_session_created
        ON companion_attachments(session_id, created_at);
      CREATE TABLE IF NOT EXISTS companion_actions (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        name TEXT NOT NULL,
        input_json TEXT NOT NULL,
        summary TEXT NOT NULL,
        impact_preview TEXT NOT NULL,
        status TEXT NOT NULL,
        approval_token TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        resolved_at TEXT,
        output_json TEXT,
        error TEXT
      );
      CREATE INDEX IF NOT EXISTS companion_actions_session_created
        ON companion_actions(session_id, created_at);
      CREATE TABLE IF NOT EXISTS companion_audit (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        action TEXT NOT NULL,
        details_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS companion_audit_project_created
        ON companion_audit(project_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS companion_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    await database
      .exec("ALTER TABLE companion_actions ADD COLUMN expires_at TEXT")
      .catch(() => undefined);
  }

  async getSettings(): Promise<CompanionSettings> {
    const row = await this.requireDatabase()
      .prepare("SELECT value FROM companion_settings WHERE key = ?")
      .then((statement) =>
        statement.get<{ value: string }>("companion.settings"),
      );
    if (row === undefined) return clone(DEFAULT_SETTINGS);
    try {
      return normalizeSettings({
        ...DEFAULT_SETTINGS,
        ...(JSON.parse(row.value) as Partial<CompanionSettings>),
      });
    } catch {
      return clone(DEFAULT_SETTINGS);
    }
  }

  async saveSettings(value: CompanionSettings): Promise<CompanionSettings> {
    const settings = normalizeSettings(value);
    await this.requireDatabase()
      .prepare(
        "INSERT INTO companion_settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .then((statement) =>
        statement.run("companion.settings", JSON.stringify(settings)),
      );
    return settings;
  }

  async listSessions(
    projectId: string,
    query: { offset: number; limit: number; search: string },
  ): Promise<Page<SessionSummary>> {
    const database = this.requireDatabase();
    const offset = clamp(query.offset, 0, 1_000);
    const limit = clamp(query.limit, 5, 100);
    const search = query.search.trim().toLowerCase();
    const where: string[] = ["project_id = ?"];
    const params: Parameter[] = [projectId];
    if (search.length > 0) {
      where.push("lower(title) LIKE ?");
      params.push(`%${search}%`);
    }
    const clause = where.join(" AND ");
    const [rows, count] = await Promise.all([
      database
        .prepare(
          `SELECT *, (SELECT COUNT(*) FROM companion_messages WHERE session_id = companion_sessions.id) AS message_count,
            (SELECT COUNT(*) FROM companion_attachments WHERE session_id = companion_sessions.id) AS attachment_count
            FROM companion_sessions WHERE ${clause} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
        )
        .then((statement) =>
          statement.all<
            SessionRow & { message_count: number; attachment_count: number }
          >(...params, limit, offset),
        ),
      database
        .prepare(
          `SELECT COUNT(*) AS count FROM companion_sessions WHERE ${clause}`,
        )
        .then((statement) => statement.get<{ count: number }>(...params)),
    ]);
    return {
      items: rows.map(toSummary),
      total: count?.count ?? 0,
      offset,
      limit,
    };
  }

  async createSession(
    projectId: string,
    input: CreateSessionInput,
  ): Promise<SessionSummary> {
    const id = generateId();
    const now = new Date().toISOString();
    const row: SessionRow = {
      id,
      project_id: projectId,
      title: input.title.trim().slice(0, 240) || "New session",
      task_mode: input.taskMode,
      provider: input.provider,
      model: input.model ?? null,
      language: input.language,
      created_at: now,
      updated_at: now,
    };
    await this.requireDatabase()
      .prepare(
        `INSERT INTO companion_sessions(id, project_id, title, task_mode, provider, model, language, created_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .then((statement) =>
        statement.run(
          row.id,
          row.project_id,
          row.title,
          row.task_mode,
          row.provider,
          row.model,
          row.language,
          row.created_at,
          row.updated_at,
        ),
      );
    return toSummary({ ...row, message_count: 0, attachment_count: 0 });
  }

  async deleteSession(id: string): Promise<void> {
    await this.requireDatabase().exec("BEGIN");
    try {
      const db = this.requireDatabase();
      await db
        .prepare("DELETE FROM companion_messages WHERE session_id = ?")
        .then((s) => s.run(id));
      await db
        .prepare("DELETE FROM companion_attachments WHERE session_id = ?")
        .then((s) => s.run(id));
      await db
        .prepare("DELETE FROM companion_actions WHERE session_id = ?")
        .then((s) => s.run(id));
      await db
        .prepare("DELETE FROM companion_sessions WHERE id = ?")
        .then((s) => s.run(id));
      await db.exec("COMMIT");
    } catch (error) {
      await this.requireDatabase()
        .exec("ROLLBACK")
        .catch(() => undefined);
      throw error;
    }
  }

  async renameSession(
    id: string,
    title: string,
  ): Promise<SessionSummary | undefined> {
    const cleaned = title.trim().slice(0, 240);
    await this.requireDatabase()
      .prepare(
        "UPDATE companion_sessions SET title = ?, updated_at = ? WHERE id = ?",
      )
      .then((statement) =>
        statement.run(cleaned, new Date().toISOString(), id),
      );
    return this.getSessionSummary(id);
  }

  async switchProvider(
    id: string,
    provider: ProviderId,
    model?: string,
    taskMode?: TaskMode,
  ): Promise<SessionSummary | undefined> {
    await this.requireDatabase()
      .prepare(
        "UPDATE companion_sessions SET provider = ?, model = ?, task_mode = COALESCE(?, task_mode), updated_at = ? WHERE id = ?",
      )
      .then((statement) =>
        statement.run(
          provider,
          model ?? null,
          taskMode ?? null,
          new Date().toISOString(),
          id,
        ),
      );
    return this.getSessionSummary(id);
  }

  async getSessionDetail(id: string): Promise<SessionDetail | undefined> {
    const database = this.requireDatabase();
    const sessionRow = await database
      .prepare("SELECT * FROM companion_sessions WHERE id = ?")
      .then((statement) => statement.get<SessionRow>(id));
    if (sessionRow === undefined) return undefined;
    const [messages, attachments] = await Promise.all([
      database
        .prepare(
          "SELECT * FROM companion_messages WHERE session_id = ? ORDER BY created_at ASC",
        )
        .then((statement) => statement.all<MessageRow>(id)),
      database
        .prepare(
          "SELECT * FROM companion_attachments WHERE session_id = ? ORDER BY created_at ASC",
        )
        .then((statement) => statement.all<AttachmentRow>(id)),
    ]);
    return {
      session: toSummary({
        ...sessionRow,
        message_count: messages.length,
        attachment_count: attachments.length,
      }),
      messages: messages.map(toMessage),
      attachments: attachments.map(toAttachment),
    };
  }

  async getSessionSummary(id: string): Promise<SessionSummary | undefined> {
    const database = this.requireDatabase();
    const row = await database
      .prepare(
        `SELECT *, (SELECT COUNT(*) FROM companion_messages WHERE session_id = companion_sessions.id) AS message_count,
          (SELECT COUNT(*) FROM companion_attachments WHERE session_id = companion_sessions.id) AS attachment_count
          FROM companion_sessions WHERE id = ?`,
      )
      .then((statement) =>
        statement.get<
          SessionRow & { message_count: number; attachment_count: number }
        >(id),
      );
    if (row === undefined) return undefined;
    return toSummary(row);
  }

  async appendMessage(
    sessionId: string,
    message: Omit<ChatMessage, "id" | "createdAt"> & {
      id?: string;
      createdAt?: string;
    },
  ): Promise<ChatMessage> {
    const id = message.id ?? generateId();
    const createdAt = message.createdAt ?? new Date().toISOString();
    await this.requireDatabase()
      .prepare(
        `INSERT INTO companion_messages(id, session_id, role, kind, content, created_at, metadata_json)
         VALUES(?, ?, ?, ?, ?, ?, ?)`,
      )
      .then((statement) =>
        statement.run(
          id,
          sessionId,
          message.role,
          message.kind,
          message.content,
          createdAt,
          message.metadata !== undefined
            ? JSON.stringify(message.metadata)
            : null,
        ),
      );
    await this.touchSession(sessionId);
    return { ...message, id, createdAt };
  }

  async appendAttachment(
    sessionId: string,
    attachment: Omit<Attachment, "id" | "createdAt" | "sessionId">,
  ): Promise<Attachment> {
    const id = generateId();
    const createdAt = new Date().toISOString();
    await this.requireDatabase()
      .prepare(
        `INSERT INTO companion_attachments(id, session_id, kind, request_id, response_id, method, url, status, content_type,
          byte_length, redacted_byte_length, redacted_preview, redaction_json, created_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .then((statement) =>
        statement.run(
          id,
          sessionId,
          attachment.kind,
          attachment.requestId,
          attachment.responseId,
          attachment.method,
          attachment.url,
          attachment.status,
          attachment.contentType,
          attachment.byteLength,
          attachment.redactedByteLength,
          attachment.redactedPreview,
          JSON.stringify(attachment.redactionSummary),
          createdAt,
        ),
      );
    await this.touchSession(sessionId);
    return { ...attachment, id, sessionId, createdAt };
  }

  async storeAction(
    sessionId: string,
    request: ActionRequest,
  ): Promise<ActionRequest> {
    await this.requireDatabase()
      .prepare(
        `INSERT INTO companion_actions(id, session_id, name, input_json, summary, impact_preview,
          status, approval_token, created_at, expires_at, resolved_at, output_json, error)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          approval_token = excluded.approval_token,
          expires_at = excluded.expires_at,
          resolved_at = excluded.resolved_at,
          output_json = excluded.output_json,
          error = excluded.error`,
      )
      .then((statement) =>
        statement.run(
          request.id,
          sessionId,
          request.name,
          JSON.stringify(request.input),
          request.summary,
          request.impactPreview,
          request.status,
          request.approvalToken ?? null,
          request.createdAt,
          request.expiresAt ?? null,
          request.resolvedAt ?? null,
          request.output !== undefined ? JSON.stringify(request.output) : null,
          request.error ?? null,
        ),
      );
    return request;
  }

  async getAction(id: string): Promise<ActionRequest | undefined> {
    const row = await this.requireDatabase()
      .prepare("SELECT * FROM companion_actions WHERE id = ?")
      .then((statement) => statement.get<ActionRow>(id));
    return row === undefined ? undefined : toAction(row);
  }

  async updateAction(
    id: string,
    patch: Partial<ActionRequest>,
  ): Promise<ActionRequest | undefined> {
    const current = await this.getAction(id);
    if (current === undefined) return undefined;
    const merged: ActionRequest = { ...current, ...patch };
    await this.requireDatabase()
      .prepare(
        "UPDATE companion_actions SET status = ?, approval_token = ?, resolved_at = ?, output_json = ?, error = ? WHERE id = ?",
      )
      .then((statement) =>
        statement.run(
          merged.status,
          merged.approvalToken ?? null,
          merged.resolvedAt ?? null,
          merged.output !== undefined ? JSON.stringify(merged.output) : null,
          merged.error ?? null,
          id,
        ),
      );
    return merged;
  }

  async listAudit(
    projectId: string,
    query: AuditQuery,
  ): Promise<Page<AuditEntry>> {
    const database = this.requireDatabase();
    const offset = clamp(query.offset, 0, 1_000);
    const limit = clamp(query.limit, 10, 200);
    const where: string[] = ["project_id = ?"];
    const params: Parameter[] = [projectId];
    if (
      typeof query.action === "string" &&
      query.action.length > 0 &&
      query.action !== "ALL"
    ) {
      where.push("action = ?");
      params.push(query.action);
    }
    if (typeof query.search === "string" && query.search.trim().length > 0) {
      where.push("(lower(action) LIKE ? OR lower(details_json) LIKE ?)");
      const needle = `%${query.search.trim().toLowerCase()}%`;
      params.push(needle, needle);
    }
    const clause = where.join(" AND ");
    const [rows, count] = await Promise.all([
      database
        .prepare(
          `SELECT * FROM companion_audit WHERE ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        )
        .then((statement) => statement.all<AuditRow>(...params, limit, offset)),
      database
        .prepare(
          `SELECT COUNT(*) AS count FROM companion_audit WHERE ${clause}`,
        )
        .then((statement) => statement.get<{ count: number }>(...params)),
    ]);
    return {
      items: rows.map(toAudit),
      total: count?.count ?? 0,
      offset,
      limit,
    };
  }

  async appendAudit(
    projectId: string,
    sessionId: string,
    action: string,
    details: Record<string, unknown>,
  ): Promise<AuditEntry> {
    if (!(await this.shouldAudit())) {
      return {
        id: generateId(),
        projectId,
        sessionId,
        action,
        details,
        createdAt: new Date().toISOString(),
      };
    }
    const id = generateId();
    const createdAt = new Date().toISOString();
    await this.requireDatabase()
      .prepare(
        `INSERT INTO companion_audit(id, project_id, session_id, action, details_json, created_at)
         VALUES(?, ?, ?, ?, ?, ?)`,
      )
      .then((statement) =>
        statement.run(
          id,
          projectId,
          sessionId,
          action,
          JSON.stringify(details),
          createdAt,
        ),
      );
    return { id, projectId, sessionId, action, details, createdAt };
  }

  private async shouldAudit(): Promise<boolean> {
    const settings = await this.getSettings();
    return settings.auditLogEnabled === true;
  }

  private async touchSession(id: string): Promise<void> {
    await this.requireDatabase()
      .prepare("UPDATE companion_sessions SET updated_at = ? WHERE id = ?")
      .then((statement) => statement.run(new Date().toISOString(), id));
  }

  private requireDatabase(): Database {
    if (this.database === undefined)
      throw new Error("Companion database is not initialized");
    return this.database;
  }
}

function toSummary(
  row: SessionRow & { message_count: number; attachment_count: number },
): SessionSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    taskMode: row.task_mode,
    provider: row.provider,
    model: row.model ?? undefined,
    language: row.language,
    messageCount: row.message_count ?? 0,
    attachmentCount: row.attachment_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    kind: row.kind,
    content: row.content,
    createdAt: row.created_at,
    metadata: parseMetadata(row.metadata_json),
  };
}

function toAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    sessionId: row.session_id,
    kind: row.kind,
    requestId: row.request_id,
    responseId: row.response_id,
    method: row.method,
    url: row.url,
    status: row.status,
    contentType: row.content_type,
    byteLength: row.byte_length,
    redactedByteLength: row.redacted_byte_length,
    redactedPreview: row.redacted_preview,
    redactionSummary: parseRedactionSummary(row.redaction_json),
    createdAt: row.created_at,
  };
}

function toAction(row: ActionRow): ActionRequest {
  return {
    id: row.id,
    sessionId: row.session_id,
    name: row.name as ActionName,
    input: parseJson(row.input_json),
    summary: row.summary,
    impactPreview: row.impact_preview,
    status: row.status,
    approvalToken: row.approval_token ?? undefined,
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? undefined,
    resolvedAt: row.resolved_at ?? undefined,
    output: row.output_json !== null ? parseJson(row.output_json) : undefined,
    error: row.error ?? undefined,
  };
}

function toAudit(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    projectId: row.project_id,
    sessionId: row.session_id,
    action: row.action,
    details: parseJson(row.details_json),
    createdAt: row.created_at,
  };
}

function parseJson(input: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(input);
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    /* fall through */
  }
  return {};
}

function parseMetadata(input: string | null): ChatMessage["metadata"] {
  if (input === null) return undefined;
  try {
    const parsed = JSON.parse(input);
    if (parsed !== null && typeof parsed === "object") {
      return parsed as ChatMessage["metadata"];
    }
  } catch {
    /* fall through */
  }
  return undefined;
}

function parseRedactionSummary(input: string): RedactionSummary {
  try {
    const parsed = JSON.parse(input);
    if (parsed !== null && typeof parsed === "object") {
      return parsed as RedactionSummary;
    }
  } catch {
    /* fall through */
  }
  return { total: 0, counts: emptyCounts(), placeholders: [] };
}

function emptyCounts(): RedactionCounts {
  return {
    authorization: 0,
    cookie: 0,
    apiKey: 0,
    jwt: 0,
    password: 0,
    token: 0,
    secret: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(Math.trunc(value), max));
}

function generateId(): string {
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 10)
  );
}

function clone<T extends object>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function normalizeSettings(value: CompanionSettings): CompanionSettings {
  return {
    defaultProvider: pickProvider(value.defaultProvider),
    defaultModel: clampString(value.defaultModel, 1, 200),
    defaultLanguage: pickLanguage(value.defaultLanguage),
    defaultTimeoutSeconds: clamp(value.defaultTimeoutSeconds, 30, 1800),
    maxOutputBytes: clamp(value.maxOutputBytes, 16_384, 4 * 1024 * 1024),
    maxInputBytes: clamp(value.maxInputBytes, 64 * 1024, 64 * 1024 * 1024),
    redactHeaders: value.redactHeaders !== false,
    redactCookies: value.redactCookies !== false,
    redactQuery: value.redactQuery !== false,
    redactJson: value.redactJson !== false,
    sanitizeOutput: value.sanitizeOutput !== false,
    requireCloudPreview: value.requireCloudPreview !== false,
    requireActionApproval: value.requireActionApproval !== false,
    auditLogEnabled: value.auditLogEnabled !== false,
    ollamaHost: clampString(value.ollamaHost, 4, 400),
    ollamaModel: clampString(value.ollamaModel, 1, 200),
    codexExecutable: clampString(value.codexExecutable, 1, 400),
    codexModel: clampString(value.codexModel, 0, 200),
    codexTimeoutSeconds: clamp(value.codexTimeoutSeconds, 60, 1800),
    qwenExecutable: migrateExecutable(
      value.qwenExecutable,
      "qwen",
      QWEN_EXECUTABLE,
    ),
    qwenModel: clampString(value.qwenModel, 0, 200),
    qwenTimeoutSeconds: clamp(value.qwenTimeoutSeconds, 60, 1800),
    claudeExecutable: migrateExecutable(
      value.claudeExecutable,
      "claude",
      OPENCLAUDE_EXECUTABLE,
    ),
    claudeModel: clampString(value.claudeModel, 0, 200),
    claudeTimeoutSeconds: clamp(value.claudeTimeoutSeconds, 60, 1800),
    claudeBrainPath:
      clampString(value.claudeBrainPath, 1, 1_000) || CLAUDE_BRAIN_PATH,
    assistantInstructions:
      clampString(value.assistantInstructions, 1, 32_000) ||
      DEFAULT_ASSISTANT_INSTRUCTIONS,
  };
}

function migrateExecutable(
  value: unknown,
  legacy: string,
  replacement: string,
): string {
  const selected = clampString(value, 1, 400);
  return selected === legacy || selected.length === 0 ? replacement : selected;
}

function clampString(value: unknown, min: number, max: number): string {
  if (typeof value !== "string") return "";
  return value.length < min
    ? ""
    : value.length > max
      ? value.slice(0, max)
      : value;
}

function pickProvider(value: unknown): ProviderId {
  return value === "CODEX" ||
    value === "QWEN" ||
    value === "CLAUDE" ||
    value === "OLLAMA"
    ? value
    : "OLLAMA";
}

function pickLanguage(value: unknown): Language {
  return value === "EN" || value === "AR" || value === "AUTO" ? value : "AUTO";
}
