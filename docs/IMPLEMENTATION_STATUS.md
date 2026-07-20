# Implementation status against the v1 plan

This file records what the plugin actually implements. It intentionally does
not treat declared types or backend-only RPCs as completed UI features.

## Working

- Caido sidebar page with Chat, Sessions, and Settings.
- Project-scoped SQLite sessions, transcripts, redacted attachments, actions,
  and audit entries.
- Ollama model discovery through `/api/tags` and generation through
  `/api/chat`.
- Codex non-interactive execution through stdin, JSONL parsing, ephemeral
  working directory, read-only sandbox, and no approvals.
- Qwen Code headless execution through stdin, stream-JSON parsing, safe mode,
  plan approval mode, tool exclusions, and wall-time limits.
- OpenClaude non-interactive JSON execution through stdin with plan mode,
  provider-profile discovery, and all tools disabled.
- Provider-specific executable, model, and timeout settings.
- Model selection lists in Chat, Sessions, and Settings.
- `Send to AI Companion` entries in Request, Response, and HTTP History menus.
- Automatic request/response attachment loading from the active Caido project.
- Persistent assistant identity and conversation history across follow-up turns.
- Structured verdict, evidence, ordered-step, and manual-check side panel.
- Mandatory redaction preview tokens for cloud CLI providers.
- Global single-flight generation, cancellation, input/output limits, output
  scrubbing, and cancellation when the active Caido project changes.
- Backend implementations for the five restricted Caido actions with schema,
  approval-token, and scope checks.

## Partial

- Provider Probe verifies executable discovery, version, and model catalog.
  It does not spend tokens on a live cloud inference, so authentication and
  account model entitlement are finally verified only on the first send.
- Structured analysis accepts the documented JSON block and safely falls back
  to raw text. Schema retry is not implemented yet.
- Backend action RPCs execute real Caido operations, but no model-output parser
  proposes them automatically.
- Linux has been exercised locally. Path resolution includes Windows PATHEXT,
  but macOS and Windows need runtime acceptance testing in Caido.

## Not implemented yet

- Strict `AnalysisResult` JSON schema enforcement and one retry on malformed
  output, and raw-text fallback with actions disabled.
- Full Markdown rendering and dedicated finding cards (the side panel already
  renders verdicts and never uses a model-only `Confirmed` label).
- Frontend action proposal cards with Allow once / Deny controls and action
  completion events.
- Dedicated `turn-complete`, `turn-error`, `action-proposed`, and
  `action-complete` events. Current events are `turn.status`, `turn.delta`, and
  `session.updated`.
- UI automation for context menus, preview flow, verdict cards, action cards,
  and missing-provider states.
