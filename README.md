# caido-ai-companion

A local AI Companion plugin for [Caido](https://caido.io). It runs four AI
back-ends — a local **Ollama** instance, **Codex CLI**, **Qwen Code**, and
**OpenClaude** — inside Caido's UI with strict redaction and single-flight
turn management.

> **Status:** 0.5.0 — preview. Use in a lab environment first; the web-clip
> hardening is not a substitute for a properly scoped Caido workflow.

---

## Features

- **Four provider adapters** (`OllamaAdapter`, `CodexAdapter`, `QwenAdapter`,
  `ClaudeAdapter`) behind the same `ProviderAdapter` interface.
- **Discovered model pickers** instead of free-text model fields. Ollama reads
  `/api/tags`, Codex reads `codex debug models`, and Qwen/Claude read their
  user configuration with documented fallback aliases.
- **ClaudeBrain playbook library** with searchable previews, explicit
  activation, and deterministic Auto Router support across every provider.
- **Strict redaction layer** that scrubs authorization headers, cookies,
  JSON tokens, JWTs, AWS/Stripe/GitHub/Slack/OpenAI/Anthropic API keys,
  PEM/SSH private keys, and contextual base64/hex secrets. Allows per-turn
  allow-lists for key names and values.
- **Scope-safe action system** with five built-in capabilities
  (`fetchRequest`, `httpqlSearch`, `createReplayDraft`,
  `sendRequestInScope`, `createFindingDraft`). High-risk actions require
  an approval token that you can echo back from the prompt.
- **SQLite-backed store** with project-scoped sessions, messages,
  attachments, action queue, settings, and an audit log.
- **Single-flight orchestrator** ensures only one generation runs across the
  plugin at a time. Cancel-from-UI is wired through `AbortController`.
- **Dark-theme Vue UI** with four tabs (Chat, Sessions, Brain, Settings) and a
  redaction preview pane.
- **Bilingual documentation** (English + Arabic) covering setup, safety
  guarantees, and quick start recipes.

---

## Getting started

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The plugin is loaded into Caido via the workflow defined in
`.github/workflows/` (Caido's standard `caido-dev` watch/build).

### Provider requirements

| Provider            | Cloud | Binary / Host required                               |
| ------------------- | ----- | ----------------------------------------------------- |
| `OLLAMA`            | No    | `http://127.0.0.1:11434` running, model name           |
| `CODEX`             | Yes   | `codex` executable on PATH (or custom `codexExecutable`) |
| `QWEN`              | Yes   | `qwen` executable on PATH (or custom `qwenExecutable`) |
| `CLAUDE`            | Yes   | `claude` executable on PATH (or custom `claudeExecutable`) |

The `SettingsView` includes a **Probe** button for each provider that runs
the executable/version check and reports back the resolved path /
available models.

---

## Safety guarantees

1. **No silent outbound traffic.** The plugin never invokes a remote model
   unless the turn is started from the chat view. There are no ambient
   timers.
2. **Single-flight turns.** The plugin has at most one in-flight generation.
   Cancelling from the UI immediately aborts the underlying adapter.
3. **Cloud preview is explicit.** Cloud providers refuse
   turns that have no user prompt — the **Preview** button in the chat
   toolbar shows what will be sent.
4. **Redaction is on by default** for OAuth headers, cookies, and
   sensitive JSON keys. The mode can be relaxed only for Ollama traffic.
5. **Action approval tokens.** `sendRequestInScope` and
   `createReplayDraft` always require an approval token echoed back from
   the original prompt. `fetchRequest` and `httpqlSearch` are
   auto-approved but still audited.
6. **Output scrubbing.** A second pass on the model's output removes any
   literal that the redactor classified as a secret, preventing echo
   attacks.
7. **Audit log.** Every turn, action request, and approval/denial is
   recorded with a project-scoped id. Disable in settings if you need to.

---

## Architecture

```
packages/
  backend/src/
    types.ts            ─ shared types (RPCs, events, settings)
    redactor.ts         ─ redaction primitives
    store.ts            ─ SQLite-backed sessions / messages / audit
    actions.ts          ─ five actions with validation + approval
    orchestrator.ts     ─ turn state machine, single-flight, cancel
    adapters/
      types.ts          ─ ProviderAdapter contract
      transport.ts      ─ spawn helpers, version probe, JSON-streams
      ollama.ts         ─ HTTP /api/chat
      codex.ts          ─ `codex exec --json --sandbox read-only`
      qwen.ts           ─ Qwen headless `stream-json` in plan mode
      claude.ts         ─ Claude Code print mode with JSON output
    index.ts            ─ RPC + event wiring
  frontend/src/
    index.ts            ─ bootstrap and sidebar page
    App.vue             ─ tabbed shell
    sdk.ts              ─ typed SDK plugin
    plugins/confirm.ts  ─ approval modal
    views/
      ChatView.vue      ─ messages, attachments, cancel, preview
      SessionsView.vue  ─ list / create / clone / rename / provider switch
      SettingsView.vue  ─ providers, redaction toggles, audit log
    styles/ai-companion.css
```

The purple-print contract between backend and frontend lives in
`packages/backend/src/types.ts`. The frontend imports it as `backend/src/types`.

---

## RPC surface

All RPCs are registered in `packages/backend/src/index.ts`:

| RPC                    | Purpose                                                |
| ---------------------- | ------------------------------------------------------ |
| `listSessions`         | Paged session list per project                         |
| `createSession`        | Create a new session                                   |
| `cloneSession`         | Deep-clone an existing session                         |
| `deleteSession`        | Remove a session + its messages                        |
| `renameSession`        | Edit title                                             |
| `switchSessionProvider`| Switch provider/model/mode mid-session                 |
| `getSession`           | Full transcript view                                   |
| `getSettings`          | Read persisted settings                                |
| `saveSettings`         | Persist + normalize settings                           |
| `sendMessage`          | Run a single turn                                      |
| `cancelTurn`           | Abort an in-flight turn                                |
| `previewOutbound`      | Build a redacted copy of the prompt + attachments      |
| `testProvider`         | Health probe one provider                              |
| `describeActions`      | Enumerate the five actions                             |
| `requestAction`        | Stage an action for approval                           |
| `approveAction`        | Echo the approval token                                |
| `denyAction`           | Decline an action                                      |
| `listAudit`            | Paged audit log entries per project                    |
| `listCapabilities`     | Health summary and model lists for all providers       |

The backend action RPCs exist, but the action proposal/approval cards and
Caido request context-menu integration are not wired in the current preview.
See [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

### Events

| Event              | Payload                                  |
| ------------------ | ---------------------------------------- |
| `turn.status`      | `{ sessionId, phase, message, … }`       |
| `turn.delta`       | `{ sessionId, text }`                    |
| `session.updated`  | Session summary                          |

---

## Configuration

`CompanionSettings` (see `types.ts`) is the single source of truth. The
`SettingsView` lets you tweak every field, including:

- redaction toggles (`redactHeaders`, `redactCookies`, `redactQuery`,
  `redactJson`, `sanitizeOutput`)
- provider host/executable paths and timeouts
- `requireCloudPreview` (refuse turns without prompts for cloud backends)
- `requireActionApproval` (require tokens for every high-risk action)
- `auditLogEnabled` (persist audit entries; the in-memory path is kept
  regardless)

---

## Testing

The test suite is wired through `vitest.config.ts`. Its current whole-plugin
coverage floor is 45% statements, 40% branches, 45% functions, and 50% lines;
the security-critical redactor, orchestrator, and action executor each have
substantially higher coverage. Run:

```bash
pnpm test
pnpm lint
pnpm typecheck
pnpm knip
```

---

## Local development

```bash
pnpm install
pnpm watch     # builds backend + frontend on file change
```

The plugin uses Caido's standard `caido-dev` toolchain — see
`.github/workflows/` for the build/test wrapper.

---

## License

MIT. See [LICENSE](./LICENSE).
