# Recommended workflows

A few recipes for getting the most out of the AI Companion. Pick a mode,
attach the HTTP transcript(s), and review the redaction preview before
sending.

## Observe → explain

1. Open the matching request/response in Caido, switch to the **Chat**
   tab.
2. Pick `EXPLAIN`. Attach the request text as a file.
3. The plugin redacts `Authorization`, `Cookie`, JWTs, and JSON tokens,
   then sends the redacted version to the active provider.
4. Read the assistant's explanation. If needed, ask for a structured
   breakdown by switching mode to `SECURITY_REVIEW`.

## Burp-style "what's worth testing?"

1. Use `WHAT_SHOULD_I_TEST` with the same attached transcript.
2. The assistant produces three to five high-leverage checks for you to
   revisit in the Repeater.
3. Use the `httpqlSearch` action from the model's response to surface
   related occurrences in Caido history.

## Investigating a candidate finding

1. Pin the candidate in the session (mode `FALSE_POSITIVE_CHECK`).
2. The assistant weighs the supporting vs. contradicting evidence.
3. If you agree with the assistant's verdict, use the
   `createFindingDraft` action to push a preliminary note to Caido's
   findings list. The token is required for approval.

## Hands-off local model

1. Run `ollama serve` locally; the SettingsView should report `Ready`.
2. Pick Ollama as the provider in the **Chat** toolbar.
3. The redactor's mode relaxes only for Ollama — keep
   `redactHeaders`/`redactJson` enabled so untrusted traffic doesn't
   leak.

## Switching to a cloud backend

1. Pick **Codex** or **Qwen** as the session provider.
2. Use the **Preview redaction** button to verify what will be sent.
3. The cloud provider requires a non-empty user prompt — the UI
   refuses to send blanks.
4. Action approvals always require the explicit token echoed back.
