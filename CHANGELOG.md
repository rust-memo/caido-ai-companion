# Changelog

## [0.5.1] — 2026-07-20

- Replace the fixed evidence matrix with one stable 12-column card renderer
  whose optional sections appear only when populated.
- Add structured request-purpose, assumptions, report-back, item provenance,
  severity, expected-result, and manual-step data across every provider.
- Add optional `other1` and `other2` fallback sections; empty sections never
  render and the model cannot control presentation or layout.
- Add responsive card sizing, four-item previews, Show more/less controls, and
  direct follow-up actions for manual steps and requested results.
- Separate `displayAnswer` from the nested `analysis` object so provider JSON
  remains out of Chat while the side panel receives structured data.

## [0.5.0] — 2026-07-20

- Parse assessments from `analysis_json`, ordinary JSON fences, embedded or
  nested JSON, and labeled Markdown provider responses.
- Preserve real verdict and confidence values across provider variations and
  reparse stored fallback results when a session is opened.
- Add a searchable ClaudeBrain tab with playbook previews, connection health,
  Auto Router, and one-click Chat activation.
- Inject only the resolved playbook into Ollama, Codex, Qwen, or OpenClaude
  with explicit Caido-safe constraints and no automatic hook execution.
- Surface the active playbook in outbound previews, response badges, and audit
  events.

## [0.4.3] — 2026-07-20

- Give the Analysis results workspace its own reliable scroll viewport while
  keeping the header and action buttons visible.
- Fix expanded analysis sizing and stacking on desktop and narrow layouts.
- Add an always-visible close control and Escape-key support for expanded mode.

## [0.4.2] — 2026-07-20

- Rebuild the analysis workspace as a compact evidence matrix matching the
  supplied side-panel reference.
- Add Open analysis controls per assistant response and an expand/restore
  workspace button.
- Turn suggested steps, manual checks, and follow-up questions into safe
  composer actions tied to the selected response.
- Strengthen the structured-analysis contract to prohibit invented evidence
  and require scoped, manually verifiable next steps.
- Produce an explicitly inconclusive, zero-confidence fallback workspace when
  a provider returns plain text instead of structured analysis.

## [0.4.1] — 2026-07-20

- Force readable dark colors for every select dropdown and option in Caido.
- Reduce the header, navigation, toolbar controls, and composer footprint.
- Fix cloud Send requiring two clicks by mounting the confirmation dialog
  inside the plugin, correcting its prefixed styles, and locking concurrent
  submissions until the first Send flow finishes.

## [0.4.0] — 2026-07-20

- Rebuild the Chat workspace to match the supplied enhanced UI reference:
  desktop split panels, embedded composer, luminous brand header, status bar,
  rich attachment/redaction cards, and a dedicated results workspace.
- Add result actions for Replay drafts, Finding drafts, and manual-result
  follow-ups; each action prepares an explicit prompt instead of silently
  executing a side effect.
- Improve responsive behavior while retaining selectable results, safe
  Markdown rendering, clipboard actions, and all provider workflows.

## [0.3.9] — 2026-07-20

- Make assistant text and analysis results selectable with clear selection
  highlighting.
- Add per-message Copy buttons with clipboard fallback and copied feedback.
- Render responses as safe Markdown blocks without injecting model HTML.
- Redesign result cards, verdict confidence, evidence groups, message headers,
  and responsive analysis layout.

## [0.3.8] — 2026-07-20

- Fix Qwen/OpenClaude/Codex receiving an empty stdin inside Caido LLRT by
  writing the payload before calling the runtime's zero-argument `end()`.
- Log safe turn-phase transitions to the Caido log for runtime diagnostics.

## [0.3.7] — 2026-07-20

- Fix every CLI turn failing inside Caido LLRT with `not a function` by
  removing unsupported Node timer `unref()` calls.
- Preserve timeout cancellation using standard timers that Caido supports.

## [0.3.6] — 2026-07-20

- Show queued Caido requests and responses as visible attachment cards with
  HTTP previews, sizes, and remove controls before sending.
- Keep redacted session traffic visible in the Analysis panel after a turn.
- Replace the stale attachment notice with a provider response confirmation.

## [0.3.5] — 2026-07-20

- Fix Qwen and OpenClaude headless input so the real Caido prompt is consumed
  from stdin and the CLI exits with a response.
- Load the selected OpenClaude profile through a private, per-turn provider
  environment file; no API key is placed in process arguments.
- Support OpenClaude `providerProfiles` stored as either an array or an object.
- Accept the cloud-preview confirmation from the same Send action.

## [0.3.4] — 2026-07-20

- Keep the Chat view mounted while switching tabs and immediately apply saved
  default provider/model changes.
- Fix cloud Send on LLRT by encoding preview tokens without unsupported
  `Buffer.toString("base64url")`.
- Generate a ready-to-send security-review prompt when Caido traffic is attached.
- Review and confirm a redacted cloud payload in the same Send click.

## [0.3.3] — 2026-07-20

- Run NVM-installed Qwen, OpenClaude, and Codex through their sibling Node 22
  binary because Caido LLRT `spawn` cannot override the child environment.
- Create an isolated OpenClaude provider-profile file for each turn, so the
  selected configured profile works without passing secrets in arguments.

## [0.3.2] — 2026-07-20

- Removed use of the unavailable LLRT global `process`; provider probing now
  uses `os.homedir()`, `os.platform()`, and an explicit executable search path.

## [0.3.1] — 2026-07-20

- Fixed backend startup on Caido LLRT by using its supported bare module names
  (`crypto`, `child_process`, `fs/promises`, `os`, `path`, and `buffer`).

## [0.3.0] — 2026-07-20

- Added OpenClaude provider-profile and model discovery from `~/.openclaude/settings.json`.
- Fixed Qwen/OpenClaude Node resolution for absolute NVM executable paths.
- Added `Send to AI Companion` to request, response, and HTTP History menus.
- Added persistent assistant identity, conversation history, and structured analysis panel.

All notable changes to `caido-ai-companion` are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] — 2026-07-19

### Added

- Claude Code provider using non-interactive JSON output and plan-mode safety.
- Provider-specific model settings and model dropdowns across Chat, Sessions,
  and Settings.
- Model discovery from Ollama tags, the Codex debug catalog, and Qwen/Claude
  user settings.
- Real execution for the five Caido actions, including HTTPQL results,
  Replay drafts, Finding drafts, and scope-gated request sends.
- Orchestrator and action-executor coverage for provider selection,
  cancellation, project isolation, input limits, redaction, and scope checks.

### Fixed

- Qwen headless arguments and current stream-JSON response parsing.
- Invalid cross-provider defaults no longer send the Ollama model name to
  Codex or Qwen.
- The UI now falls back to an installed Ollama model when the saved model is
  no longer present.
- Caido frontend initialization now uses the current SDK contracts for backend
  events, project changes, navigation, and sidebar registration.
- Session provider/model selection now reaches the correct adapter using the
  persisted settings instead of always falling back to Ollama defaults.
- Codex and Qwen invocation arguments now match their current CLI interfaces,
  and user cancellation terminates the active HTTP/CLI transport.
- Chat now creates and loads real sessions, persists transcripts, previews the
  backend's actual redacted payload, and requires review before cloud sends.
- Raw HTTP attachments now receive structured header, query, and body
  redaction with untrusted-data wrapping.
- Approval tokens now use cryptographically secure randomness and preserve
  their expiry when stored in SQLite.
- Distinct secrets now receive distinct stable placeholders.

### Changed

- Generation is globally single-flight and is cancelled when the active Caido
  project changes.
- Session cloning also copies redacted attachments.
- Lint and dead-code checks now pass against the actual Caido runtime targets.

## [0.1.0] — 0.x initial MVP

### Added

- Three provider adapters: Ollama, Codex CLI, Qwen CLI.
- Single-turn orchestrator with cancel/`AbortController` plumbing.
- Strict redaction module (headers, cookies, JSON, JWTs, well-known API
  keys, PEM/SSH private keys, contextual base64/hex).
- Five scope-safe actions (`fetchRequest`, `httpqlSearch`,
  `createReplayDraft`, `sendRequestInScope`, `createFindingDraft`) with
  approval tokens for high-risk actions.
- SQLite-backed local store with sessions, messages, attachments,
  actions, audit log, and per-project scoping.
- Vue 3 dark theme UI with three tabs (Chat / Sessions / Settings), a
  redaction preview pane, and a confirmation dialog helper.
- Bilingual documentation (English `README.md`, Arabic `README.ar.md`)
  plus a SECURITY and WORKFLOWS guide.
- `vitest` test suite covering redaction, action validation,
  transport helpers, and the store.
