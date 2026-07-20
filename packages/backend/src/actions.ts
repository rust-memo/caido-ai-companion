import { randomBytes } from "crypto";

import type {
  ActionApproval,
  ActionName,
  ActionRequest,
  ActionStatus,
  ProviderId,
} from "./types";

/**
 * Known actions the companion can request on the user's behalf. Each entry
 * declares its risk category, the Caido capability it relies on, and a JSON
 * schema describing the input payload so the redactor/orchestrator can
 * validate before enqueueing an approval.
 */
export type ActionDescriptor = {
  readonly name: ActionName;
  readonly label: string;
  readonly description: string;
  readonly capability: "read" | "search" | "drafts" | "send" | "findings";
  readonly risk: "low" | "medium" | "high";
  readonly requiresApproval: boolean;
  readonly cloudOnly: boolean;
  readonly schema: ActionSchema;
};

export type ActionSchema = {
  readonly type: "object";
  readonly properties: Record<string, JsonSchema>;
  readonly required: ReadonlyArray<string>;
};

export type JsonSchema =
  | { type: "string"; pattern?: string; minLength?: number; maxLength?: number }
  | { type: "number"; minimum?: number; maximum?: number }
  | { type: "boolean" }
  | { type: "array"; items: JsonSchema; maxItems?: number }
  | {
      type: "object";
      properties?: Record<string, JsonSchema>;
      required?: ReadonlyArray<string>;
    };

export const ACTION_DESCRIPTORS: Record<ActionName, ActionDescriptor> = {
  fetchRequest: {
    name: "fetchRequest",
    label: "Fetch request",
    description:
      "Read a stored Caido request by ID so the assistant can inspect it.",
    capability: "read",
    risk: "low",
    requiresApproval: false,
    cloudOnly: false,
    schema: {
      type: "object",
      properties: {
        requestId: {
          type: "string",
          pattern: "^[A-Za-z0-9_:-]+$",
          minLength: 1,
          maxLength: 256,
        },
      },
      required: ["requestId"],
    },
  },
  httpqlSearch: {
    name: "httpqlSearch",
    label: "Search requests (HTTPQL)",
    description: "Run an HTTPQL query against Caido's HTTP history.",
    capability: "search",
    risk: "low",
    requiresApproval: false,
    cloudOnly: false,
    schema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: 4_000 },
        limit: { type: "number", minimum: 1, maximum: 200 },
      },
      required: ["query"],
    },
  },
  createReplayDraft: {
    name: "createReplayDraft",
    label: "Create replay draft",
    description: "Stage a replay session in Caido with the AI's edits applied.",
    capability: "drafts",
    risk: "medium",
    requiresApproval: true,
    cloudOnly: false,
    schema: {
      type: "object",
      properties: {
        fromRequestId: { type: "string", minLength: 1, maxLength: 256 },
        modifications: {
          type: "object",
          properties: {
            setHeaders: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string", minLength: 1, maxLength: 256 },
                  value: { type: "string", maxLength: 16_384 },
                },
                required: ["name", "value"],
              },
              maxItems: 32,
            },
            setBody: { type: "string", maxLength: 65_536 },
          },
        },
        note: { type: "string", maxLength: 2_000 },
      },
      required: ["fromRequestId"],
    },
  },
  sendRequestInScope: {
    name: "sendRequestInScope",
    label: "Send request in scope",
    description: "Resend a request inside the scope (Repeater).",
    capability: "send",
    risk: "high",
    requiresApproval: true,
    cloudOnly: false,
    schema: {
      type: "object",
      properties: {
        requestId: { type: "string", minLength: 1, maxLength: 256 },
        modifications: {
          type: "object",
          properties: {
            setHeaders: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string", minLength: 1, maxLength: 256 },
                  value: { type: "string", maxLength: 16_384 },
                },
                required: ["name", "value"],
              },
              maxItems: 32,
            },
            setBody: { type: "string", maxLength: 65_536 },
          },
        },
      },
      required: ["requestId"],
    },
  },
  createFindingDraft: {
    name: "createFindingDraft",
    label: "Create finding draft",
    description: "Create a draft finding in Caido from the AI's analysis.",
    capability: "findings",
    risk: "medium",
    requiresApproval: true,
    cloudOnly: false,
    schema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 240 },
        description: { type: "string", minLength: 1, maxLength: 32_000 },
        severity: { type: "string" },
        host: { type: "string", maxLength: 240 },
        requestId: { type: "string", minLength: 1, maxLength: 256 },
      },
      required: ["title", "description", "requestId"],
    },
  },
};

/**
 * Generate a random base32 token that the user must echo back when approving.
 */
export function generateApprovalToken(): string {
  const bytes = randomBytes(15);
  let token = "";
  for (const byte of bytes) {
    token += ALPHABET[byte % ALPHABET.length];
  }
  return token.match(/.{1,5}/g)?.join("-") ?? token;
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export type ValidationResult =
  | { kind: "Ok"; value: Record<string, unknown> }
  | { kind: "Error"; error: string };

/**
 * Structural validator for action payloads. We intentionally avoid a full
 * JSON-schema dependency so the runtime stays small; the schemas we ship are
 * deliberately shallow.
 */
export function validateActionInput(
  name: ActionName,
  input: unknown,
): ValidationResult {
  const descriptor = ACTION_DESCRIPTORS[name];
  if (descriptor === undefined) {
    return { kind: "Error", error: `Unknown action ${String(name)}` };
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { kind: "Error", error: "Action input must be an object" };
  }
  const payload = input as Record<string, unknown>;
  for (const key of descriptor.schema.required) {
    if (!(key in payload)) {
      return { kind: "Error", error: `Missing required field: ${key}` };
    }
  }
  for (const [key, schema] of Object.entries(
    descriptor.schema.properties ?? {},
  )) {
    const candidate = payload[key];
    if (candidate === undefined) continue;
    const err = checkSchema(key, candidate, schema);
    if (err !== undefined) return { kind: "Error", error: err };
  }
  return { kind: "Ok", value: payload };
}

function checkSchema(
  name: string,
  value: unknown,
  schema: JsonSchema,
): string | undefined {
  switch (schema.type) {
    case "string": {
      if (typeof value !== "string") {
        return `${name} must be a string`;
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        return `${name} is shorter than ${schema.minLength} chars`;
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        return `${name} is longer than ${schema.maxLength} chars`;
      }
      if (
        schema.pattern !== undefined &&
        !new RegExp(schema.pattern).test(value)
      ) {
        return `${name} does not match expected pattern`;
      }
      return undefined;
    }
    case "number": {
      if (typeof value !== "number" || Number.isNaN(value)) {
        return `${name} must be a number`;
      }
      if (schema.minimum !== undefined && value < schema.minimum) {
        return `${name} must be >= ${schema.minimum}`;
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        return `${name} must be <= ${schema.maximum}`;
      }
      return undefined;
    }
    case "boolean": {
      if (typeof value !== "boolean") return `${name} must be a boolean`;
      return undefined;
    }
    case "array": {
      if (!Array.isArray(value)) return `${name} must be an array`;
      if (schema.maxItems !== undefined && value.length > schema.maxItems) {
        return `${name} exceeds ${schema.maxItems} items`;
      }
      for (const item of value) {
        const err = checkSchema(name + "[*]", item, schema.items);
        if (err !== undefined) return err;
      }
      return undefined;
    }
    case "object": {
      if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return `${name} must be an object`;
      }
      for (const required of schema.required ?? []) {
        if (!(required in (value as Record<string, unknown>))) {
          return `${name}.${required} is required`;
        }
      }
      for (const [subKey, subSchema] of Object.entries(
        schema.properties ?? {},
      )) {
        const subVal = (value as Record<string, unknown>)[subKey];
        if (subVal === undefined) continue;
        const err = checkSchema(`${name}.${subKey}`, subVal, subSchema);
        if (err !== undefined) return err;
      }
      return undefined;
    }
  }
}

/**
 * Build a new `ActionRequest` from a validated input. The orchestrator uses
 * this exact factory so caller-side handling stays consistent.
 */
export function createActionRequest(args: {
  id: string;
  sessionId: string;
  name: ActionName;
  input: Record<string, unknown>;
  provider: ProviderId;
  cloudOnly: boolean;
  expiresInSeconds: number;
}): ActionRequest {
  const descriptor = ACTION_DESCRIPTORS[args.name];
  const status = initialStatus(descriptor, args.cloudOnly);
  const createdAt = new Date().toISOString();
  return {
    id: args.id,
    sessionId: args.sessionId,
    name: args.name,
    input: args.input,
    summary: summarize(args.name, args.input),
    impactPreview: impactPreview(args.name),
    status,
    createdAt,
    approvalToken: status === "PENDING" ? generateApprovalToken() : undefined,
    expiresAt: new Date(
      Date.now() + args.expiresInSeconds * 1_000,
    ).toISOString(),
  };
}

function initialStatus(
  descriptor: ActionDescriptor,
  cloudOnly: boolean,
): ActionStatus {
  if (!descriptor.requiresApproval) return "APPROVED";
  if (descriptor.risk === "high") return "PENDING";
  return "PENDING";
}

/**
 * Compare a submitted approval against the stored token + idempotency guard.
 */
export function verifyApproval(
  request: ActionRequest,
  approval: ActionApproval,
  now: Date = new Date(),
): { ok: true } | { ok: false; error: string } {
  if (approval.actionId !== request.id) {
    return { ok: false, error: "Approval action id mismatch" };
  }
  if (request.status !== "PENDING") {
    return {
      ok: false,
      error: `Action is ${request.status.toLowerCase()} and cannot be approved`,
    };
  }
  const expiresAt = readExpiry(request);
  if (expiresAt !== undefined && expiresAt.getTime() < now.getTime()) {
    return { ok: false, error: "Approval token has expired" };
  }
  if (
    request.approvalToken === undefined ||
    request.approvalToken.length === 0
  ) {
    return { ok: false, error: "No approval token was issued" };
  }
  if (!safeEqual(request.approvalToken, approval.token)) {
    return { ok: false, error: "Approval token mismatch" };
  }
  return { ok: true };
}

function readExpiry(request: ActionRequest): Date | undefined {
  const candidate = request.expiresAt;
  if (typeof candidate !== "string") return undefined;
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Compute a short human-readable summary of an action for the approval UI.
 */
export function summarize(
  name: ActionName,
  input: Record<string, unknown>,
): string {
  switch (name) {
    case "fetchRequest":
      return `Read request ${truncate(input["requestId"], 40)}`;
    case "httpqlSearch":
      return `HTTPQL search: ${truncate(input["query"], 60)}`;
    case "createReplayDraft":
      return `Replay draft from ${truncate(input["fromRequestId"], 36)}`;
    case "sendRequestInScope":
      return `Send request ${truncate(input["requestId"], 36)} in scope`;
    case "createFindingDraft":
      return `Draft finding "${truncate(input["title"], 80)}"`;
  }
}

export function impactPreview(name: ActionName): string {
  switch (name) {
    case "fetchRequest":
      return "Reads a stored request from Caido's history. No side effects on the target host.";
    case "httpqlSearch":
      return "Searches Caido's history. No outbound traffic is generated.";
    case "createReplayDraft":
      return "Stages a replay session. The request is NOT sent until you open it from Repeater.";
    case "sendRequestInScope":
      return "Sends a request through Caido's Repeater (scope-bound). Confirm the target before approving.";
    case "createFindingDraft":
      return "Creates a draft finding only. It is NOT published until you review it.";
  }
}

function truncate(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}
