# Security guarantees

The redaction layer is the single source of trust for the AI Companion.
This document explains the guarantees and lists known limitations.

## Header redaction

The redactor treats the following headers as always-sensitive:

- `Authorization` and `Proxy-Authorization`
- `Cookie` and `Set-Cookie`
- `X-Api-Key`, `X-Auth-Token`, `X-CSRF-Token`, `X-Access-Token`,
  `X-Session-Token`, `X-Shopify-Access-Token`, `X-Amz-Security-Token`,
  `Api-Key`, `Apikey`

In addition, any header whose name matches
`(secret|token|password|passwd|pwd|bearer|credential|api[-_]?key|session|signature|auth)`
is replaced with the appropriate placeholder.

## Body redaction

- JSON bodies are walked deeply; keys matching sensitive patterns have
  their values replaced with opaque placeholders.
- `application/x-www-form-urlencoded` bodies are parsed, sensitive
  field names are redacted, and the URL-encoded form is rebuilt.
- Free-text bodies are scanned against a curated set of patterns
  (`AWS_ACCESS_KEY`, `GITHUB_TOKEN`, `SLACK_TOKEN`,
  `GOOGLE_API_KEY`, `STRIPE_LIVE_KEY`, `STRIPE_TEST_KEY`,
  `OPENAI_KEY`, `ANTHROPIC_KEY`, `NPM_TOKEN`, `PYPI_TOKEN`,
  `SENDGRID_KEY`, `TWILIO_KEY`, `GOOGLE_OAUTH_REFRESH`).
- PEM/SSH/RSA private key blocks are detected in any body.

## Untrusted data wrapper

All HTTP bodies attached to a prompt are wrapped using
`wrapUntrusted(label, body)` which inserts a clear fenced marker and a
do-not-follow-instructions header. The model is told to treat the
contents as data.

## Output scrubbing

After the model responds, the orchestrator runs the full text through
`scrubOutput`. Any literal that was classified as sensitive during the
outbound turn is replaced with its placeholder. This prevents the
assistant from accidentally echoing a secret back into the transcript.

## Limitations

- Free-text UUIDs are not masked by default — opt-in via `maskUuids`
  so we never accidentally mask decision-relevant session tokens.
- The redactor avoids matching base64/hex unless adjacent to a
  sensitive keyword to limit false positives. This means that **bare**
  base64 strings are not redacted; the orchestrator documents this so
  reviewers know to scrub sensitive artifacts manually.
- Custom secret patterns can be added via `customSecretPatterns`, which
  accepts an array of strings used verbatim.
