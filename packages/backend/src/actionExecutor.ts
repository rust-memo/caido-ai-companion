import type { SDK } from "caido:plugin";
import type { RequestSpec } from "caido:utils";

import type { ActionRequest } from "./types";

const MAX_RAW_PREVIEW = 64 * 1024;

export async function executeAction(
  sdk: SDK,
  action: ActionRequest,
): Promise<Record<string, unknown>> {
  switch (action.name) {
    case "fetchRequest":
      return fetchRequest(sdk, requiredString(action.input, "requestId"));
    case "httpqlSearch":
      return httpqlSearch(sdk, action.input);
    case "createReplayDraft":
      return createReplayDraft(sdk, action.input);
    case "sendRequestInScope":
      return sendRequestInScope(sdk, action.input);
    case "createFindingDraft":
      return createFindingDraft(sdk, action.input);
  }
}

async function fetchRequest(
  sdk: SDK,
  requestId: string,
): Promise<Record<string, unknown>> {
  const pair = await sdk.requests.get(requestId);
  if (pair === undefined) throw new Error("Request not found in Caido history");
  return {
    requestId: pair.request.getId(),
    method: pair.request.getMethod(),
    url: pair.request.getUrl(),
    requestRaw: truncate(pair.request.getRaw().toText()),
    responseStatus: pair.response?.getCode(),
    responseRaw:
      pair.response === undefined
        ? undefined
        : truncate(pair.response.getRaw().toText()),
  };
}

async function httpqlSearch(
  sdk: SDK,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const query = requiredString(input, "query");
  const limit = numberInRange(input["limit"], 1, 200, 50);
  const page = await sdk.requests.query().filter(query).first(limit).execute();
  return {
    query,
    count: page.items.length,
    hasNextPage: page.pageInfo.hasNextPage,
    items: page.items.map((item) => ({
      requestId: item.request.getId(),
      method: item.request.getMethod(),
      url: item.request.getUrl(),
      status: item.response?.getCode(),
    })),
  };
}

async function createReplayDraft(
  sdk: SDK,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const requestId = requiredString(input, "fromRequestId");
  const pair = await sdk.requests.get(requestId);
  if (pair === undefined) throw new Error("Source request not found");
  const spec = applyModifications(
    pair.request.toSpec(),
    input["modifications"],
  );
  if (!sdk.requests.inScope(spec)) {
    throw new Error("Out-of-scope replay drafts are blocked");
  }
  const replay = await sdk.replay.createSession(spec);
  return { replaySessionId: replay.getId(), requestId, sent: false };
}

async function sendRequestInScope(
  sdk: SDK,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const requestId = requiredString(input, "requestId");
  const pair = await sdk.requests.get(requestId);
  if (pair === undefined) throw new Error("Source request not found");
  const spec = applyModifications(
    pair.request.toSpec(),
    input["modifications"],
  );
  if (!sdk.requests.inScope(spec)) {
    throw new Error("Out-of-scope requests are blocked");
  }
  const sent = await sdk.requests.send(spec, { save: true, plugins: true });
  return {
    sourceRequestId: requestId,
    requestId: sent.request.getId(),
    responseId: sent.response.getId(),
    status: sent.response.getCode(),
  };
}

async function createFindingDraft(
  sdk: SDK,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const requestId = requiredString(input, "requestId");
  const pair = await sdk.requests.get(requestId);
  if (pair === undefined) throw new Error("Source request not found");
  if (!sdk.requests.inScope(pair.request)) {
    throw new Error("Out-of-scope finding drafts are blocked");
  }
  const title = requiredString(input, "title");
  const description = requiredString(input, "description");
  const finding = await sdk.findings.create({
    title,
    description,
    reporter: "AI Companion (draft)",
    dedupeKey: `ai-companion:${requestId}:${stableHash(title)}`,
    request: pair.request,
  });
  return { findingId: finding.getId(), requestId, draft: true };
}

function applyModifications(
  spec: RequestSpec,
  candidate: unknown,
): RequestSpec {
  if (candidate === undefined) return spec;
  if (candidate === null || typeof candidate !== "object") {
    throw new Error("modifications must be an object");
  }
  const modifications = candidate as Record<string, unknown>;
  const headers = modifications["setHeaders"];
  if (headers !== undefined) {
    if (!Array.isArray(headers)) throw new Error("setHeaders must be an array");
    for (const header of headers) {
      if (header === null || typeof header !== "object") {
        throw new Error("Each header modification must be an object");
      }
      const record = header as Record<string, unknown>;
      spec.setHeader(
        requiredString(record, "name"),
        requiredString(record, "value", true),
      );
    }
  }
  const body = modifications["setBody"];
  if (body !== undefined) {
    if (typeof body !== "string") throw new Error("setBody must be a string");
    spec.setBody(body, { updateContentLength: true });
  }
  return spec;
}

function requiredString(
  input: Record<string, unknown>,
  key: string,
  allowEmpty = false,
): string {
  const value = input[key];
  if (typeof value !== "string" || (!allowEmpty && value.trim().length === 0)) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return value;
}

function numberInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(Math.trunc(value), max));
}

function truncate(value: string): string {
  if (value.length <= MAX_RAW_PREVIEW) return value;
  return `${value.slice(0, MAX_RAW_PREVIEW)}\n[truncated]`;
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
