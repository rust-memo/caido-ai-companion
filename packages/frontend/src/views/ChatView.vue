<template>
  <section class="chat-root">
    <header class="chat-toolbar">
      <div class="chat-toolbar-row">
        <select
          v-model="taskMode"
          class="chat-select"
          @change="invalidatePreview"
        >
          <option v-for="m in modes" :key="m.id" :value="m.id">
            {{ m.label }}
          </option>
        </select>
        <select
          :value="brainSkillId"
          class="chat-select brain-select"
          title="ClaudeBrain playbook"
          @change="brainSelectionChanged"
        >
          <option value="AUTO">Brain · Auto Router</option>
          <option value="NONE">Brain · Off</option>
          <option
            v-for="skill in brainCatalog?.skills ?? []"
            :key="skill.id"
            :value="skill.id"
          >
            Brain · {{ skill.name }}
          </option>
        </select>
        <select
          v-model="provider"
          class="chat-select"
          @change="providerChanged"
        >
          <option
            v-for="p in providers"
            :key="p.id"
            :value="p.id"
            :disabled="providerUnavailable(p.id)"
          >
            {{ providerLabel(p) }}
          </option>
        </select>
        <select v-model="model" class="chat-select" @change="invalidatePreview">
          <option value="">Use provider default</option>
          <option
            v-for="m in modelOptionsForSelected"
            :key="m.value"
            :value="m.value"
          >
            {{ m.label }}
          </option>
        </select>
        <input
          ref="fileInput"
          type="file"
          multiple
          accept="application/json,text/*"
          class="chat-hidden"
          @change="attachFiles"
        />
        <button class="chat-button ghost" type="button" @click="triggerFile">
          ◇ Attach…
        </button>
        <button class="chat-button" type="button" @click="previewOutbound">
          ◉ Preview redaction
        </button>
      </div>

      <p v-if="notice.length > 0" class="chat-notice">{{ notice }}</p>
    </header>

    <div class="chat-body">
      <section class="conversation-panel">
        <main ref="scrollEl" class="chat-scroll">
          <section v-if="attachments.length > 0" class="attachment-tray">
            <header class="attachment-tray-header">
              <div class="attachment-icon">⌕</div>
              <div>
                <strong>Attached Caido traffic</strong>
                <span class="attachment-subtitle"
                  >{{ attachments.length }} item(s) ready for analysis</span
                >
              </div>
            </header>
            <article
              v-for="attachment in attachments"
              :key="attachment.id"
              class="attachment-card"
            >
              <div class="attachment-card-header">
                <span class="badge">{{ attachment.kind }}</span>
                <strong :title="attachmentTitle(attachment)">{{
                  attachmentTitle(attachment)
                }}</strong>
                <span class="dim">{{
                  formatBytes(attachment.byteLength)
                }}</span>
                <button
                  class="link-button danger-text"
                  type="button"
                  :disabled="sending"
                  @click="removeAttachment(attachment.id)"
                >
                  Remove
                </button>
              </div>
              <details>
                <summary>View selected HTTP content</summary>
                <pre>{{ attachmentPreview(attachment.content) }}</pre>
              </details>
            </article>
          </section>
          <div v-if="outboundPreview !== undefined" class="redaction-preview">
            <div class="redaction-title">
              <span class="redaction-icon">✓</span>
              <strong>Redaction preview</strong>
            </div>
            <p v-if="outboundPreview.brainSkill" class="brain-preview">
              ClaudeBrain · {{ outboundPreview.brainSkill.name }} ·
              {{ formatBytes(outboundPreview.brainSkill.instructionBytes) }}
              playbook context
            </p>
            <pre>{{ outboundPreview.promptRedacted }}</pre>
            <ul v-if="outboundPreview.attachments.length > 0">
              <li
                v-for="a in outboundPreview.attachments"
                :key="`${a.kind}:${a.requestId}`"
              >
                {{ a.kind }} {{ a.requestId }} ·
                {{ a.redactedRaw.length }} chars ·
                {{ a.redaction.total }} secret(s)
              </li>
            </ul>
            <p class="dim">
              {{ previewRedactionTotal }} placeholder(s) ·
              {{ outboundPreview.estimatedBytes }} outbound bytes
            </p>
          </div>
          <div v-if="messages.length === 0" class="chat-empty">
            <h2>Ask the companion</h2>
            <p>
              Pick a task mode, attach HTTP transcripts (the plugin redacts
              them), then ask. Each turn is single-flight — pressing
              <em>Cancel</em> stops the active generation.
            </p>
          </div>
          <article
            v-for="m in messages"
            :key="m.id"
            class="chat-message"
            :class="{
              user: m.role === 'user',
              assistant: m.role === 'assistant',
              action: m.kind === 'ACTION',
            }"
          >
            <header class="chat-message-header">
              <div class="message-identity">
                <span class="message-avatar">{{
                  m.role === "user" ? "Y" : "AI"
                }}</span>
                <div>
                  <strong>{{
                    m.role === "user" ? "You" : assistantLabel(m)
                  }}</strong>
                  <span v-if="m.metadata?.model" class="message-model">{{
                    m.metadata.model
                  }}</span>
                </div>
              </div>
              <div class="message-actions">
                <span class="dim">{{ formatDate(m.createdAt) }}</span>
                <button
                  class="copy-button"
                  type="button"
                  :title="copiedMessageId === m.id ? 'Copied' : 'Copy response'"
                  @click="copyMessage(m)"
                >
                  {{ copiedMessageId === m.id ? "✓ Copied" : "⧉ Copy" }}
                </button>
              </div>
            </header>
            <div v-if="m.kind === 'ACTION'" class="action-card">
              <header>
                <strong>Action</strong
                ><span class="badge danger">Requires approval</span>
              </header>
              <p>{{ m.content }}</p>
            </div>
            <SafeMarkdown
              v-else-if="m.role === 'assistant'"
              class="chat-message-body result-content"
              :content="m.content"
            />
            <p v-else class="chat-message-body" dir="auto">{{ m.content }}</p>
            <footer v-if="m.metadata !== undefined" class="chat-message-footer">
              <span v-if="m.metadata.provider" class="badge">{{
                m.metadata.provider
              }}</span>
              <span v-if="m.metadata.taskMode" class="badge">{{
                m.metadata.taskMode
              }}</span>
              <span
                v-if="m.metadata.durationMs !== undefined"
                class="badge dim"
              >
                {{ Math.round(m.metadata.durationMs / 100) / 10 }}s
              </span>
              <span v-if="m.metadata.brainSkill" class="badge brain-badge">
                Brain · {{ m.metadata.brainSkill.name }}
              </span>
              <button
                v-if="m.metadata.finding !== undefined"
                class="open-analysis-button"
                type="button"
                @click="openAnalysis(m.id)"
              >
                Open analysis →
              </button>
            </footer>
          </article>
        </main>
        <form class="chat-input" @submit.prevent="sendMessage">
          <textarea
            v-model="draft"
            placeholder="Describe what the AI Companion should do…"
            :disabled="sending"
            rows="2"
            @input="invalidatePreview"
            @keydown.meta.enter.prevent="sendMessage"
          />
          <div class="chat-input-row">
            <div class="composer-tools">
              <button
                class="composer-tool"
                type="button"
                title="Attach file"
                @click="triggerFile"
              >
                ＋
              </button>
              <button
                class="composer-tool"
                type="button"
                title="Preview redaction"
                @click="previewOutbound"
              >
                ⌁
              </button>
              <span class="dim">{{ draft.length }}/4000</span>
            </div>
            <button
              v-if="sending"
              class="chat-button danger send-button"
              type="button"
              @click="cancelCurrent"
            >
              ■ Cancel
            </button>
            <button
              v-else
              class="chat-button primary send-button"
              type="submit"
            >
              ➤ Send
            </button>
          </div>
        </form>
      </section>
      <aside
        ref="analysisEl"
        class="analysis-panel"
        :class="{ expanded: analysisExpanded }"
      >
        <header class="analysis-header">
          <div>
            <span class="analysis-eyebrow">LIVE WORKSPACE</span>
            <h3>Analysis results</h3>
          </div>
          <div class="analysis-header-actions">
            <span v-if="latestAnalysis !== undefined" class="status-dot" />
            <button
              class="expand-analysis"
              type="button"
              :title="analysisExpanded ? 'Restore panel' : 'Expand analysis'"
              :aria-label="
                analysisExpanded ? 'Restore analysis panel' : 'Expand analysis'
              "
              :aria-pressed="analysisExpanded"
              @click="toggleAnalysisExpanded"
            >
              {{ analysisExpanded ? "×" : "↗" }}
            </button>
          </div>
        </header>
        <div ref="analysisScrollEl" class="analysis-scroll" tabindex="0">
          <template v-if="latestAnalysis !== undefined">
            <div
              class="analysis-verdict"
              :class="verdictClass(latestAnalysis.verdict)"
            >
              <div
                class="confidence-ring"
                :class="{ unscored: latestAnalysis.source === 'fallback' }"
              >
                {{ confidenceLabel(latestAnalysis) }}
              </div>
              <div class="verdict-copy">
                <span class="analysis-eyebrow">ASSESSMENT</span>
                <strong>{{ verdictLabel(latestAnalysis.verdict) }}</strong>
                <span>{{ assessmentSourceLabel(latestAnalysis.source) }}</span>
              </div>
              <p dir="auto">{{ latestAnalysis.summary }}</p>
            </div>
            <div class="analysis-matrix">
              <section class="analysis-row">
                <h4><span class="row-icon">▤</span> Summary</h4>
                <p dir="auto">{{ latestAnalysis.summary }}</p>
              </section>
              <section class="analysis-row">
                <h4><span class="row-icon">◉</span> Observations</h4>
                <ul v-if="latestAnalysis.observations?.length">
                  <li v-for="item in latestAnalysis.observations" :key="item">
                    {{ item }}
                  </li>
                </ul>
                <p v-else class="empty-evidence">
                  No direct observations were extracted.
                </p>
              </section>
              <section class="analysis-row supporting-row">
                <h4><span class="row-icon">✓</span> Supporting evidence</h4>
                <ul v-if="latestAnalysis.evidence.supporting.length">
                  <li
                    v-for="item in latestAnalysis.evidence.supporting"
                    :key="item"
                  >
                    {{ item }}
                  </li>
                </ul>
                <p v-else class="empty-evidence">
                  No supporting evidence supplied.
                </p>
              </section>
              <section class="analysis-row contradicting-row">
                <h4><span class="row-icon">◇</span> Contradicting evidence</h4>
                <ul v-if="latestAnalysis.evidence.contradicting.length">
                  <li
                    v-for="item in latestAnalysis.evidence.contradicting"
                    :key="item"
                  >
                    {{ item }}
                  </li>
                </ul>
                <p v-else class="empty-evidence">
                  No contradicting evidence supplied.
                </p>
              </section>
              <section
                v-if="latestAnalysis.evidence.missing.length"
                class="analysis-row missing-row"
              >
                <h4><span class="row-icon">!</span> Missing evidence</h4>
                <ul>
                  <li
                    v-for="item in latestAnalysis.evidence.missing"
                    :key="item"
                  >
                    {{ item }}
                  </li>
                </ul>
              </section>
              <section class="analysis-row steps-row">
                <h4><span class="row-icon">➤</span> Suggested steps</h4>
                <ol v-if="latestAnalysis.steps?.length">
                  <li
                    v-for="step in latestAnalysis.steps"
                    :key="`${step.order}:${step.title}`"
                  >
                    <button
                      class="row-follow-up"
                      type="button"
                      @click="
                        followUpForStep(step.order, step.title, step.details)
                      "
                    >
                      <strong>{{ step.title }}</strong>
                      <span>{{ step.details }}</span>
                    </button>
                  </li>
                </ol>
                <p v-else class="empty-evidence">
                  Ask the assistant for ordered next steps.
                </p>
              </section>
              <section class="analysis-row manual-row">
                <h4><span class="row-icon">⌕</span> Manual checks</h4>
                <ul v-if="latestAnalysis.evidence.manualVerification.length">
                  <li
                    v-for="item in latestAnalysis.evidence.manualVerification"
                    :key="item"
                  >
                    <button
                      class="row-follow-up"
                      type="button"
                      @click="
                        followUp(`Manual check result for: ${item}\nResult: `)
                      "
                    >
                      {{ item }}
                      <span class="inline-action">send result →</span>
                    </button>
                  </li>
                </ul>
                <p v-else class="empty-evidence">
                  No manual checks were supplied.
                </p>
              </section>
              <section class="analysis-row follow-up-row">
                <h4><span class="row-icon">?</span> Follow-up question</h4>
                <div v-if="latestAnalysis.followUpQuestions?.length">
                  <button
                    v-for="item in latestAnalysis.followUpQuestions"
                    :key="item"
                    class="row-follow-up question"
                    type="button"
                    @click="followUp(item)"
                  >
                    {{ item }}
                  </button>
                </div>
                <p v-else class="empty-evidence">
                  No follow-up question was supplied.
                </p>
              </section>
            </div>
          </template>
          <p v-else class="dim">
            Structured findings, steps, and manual checks will appear here.
          </p>
          <section v-if="sessionAttachments.length > 0">
            <h4>Session traffic</h4>
            <details
              v-for="attachment in sessionAttachments"
              :key="attachment.id"
              class="session-attachment"
            >
              <summary>
                {{ attachment.kind }} ·
                {{ attachment.method || attachment.status || "HTTP" }} ·
                {{ attachment.requestId }}
              </summary>
              <pre>{{ attachment.redactedPreview }}</pre>
              <span class="dim">
                {{ attachment.redactionSummary.total }} secret(s) redacted
              </span>
            </details>
          </section>
        </div>
        <footer class="analysis-actions">
          <button
            class="analysis-action"
            type="button"
            @click="
              followUp(
                'Prepare a safe Replay draft for the selected request. Do not send it yet.',
              )
            "
          >
            ▷ Replay draft
          </button>
          <button
            class="analysis-action"
            type="button"
            @click="
              followUp(
                'Prepare a Finding draft from the current evidence. Keep the verdict unconfirmed until manually verified.',
              )
            "
          >
            ▤ Finding draft
          </button>
          <button
            class="analysis-action push-right"
            type="button"
            @click="followUp('Manual verification result:\n')"
          >
            ➤ Send manual result
          </button>
        </footer>
      </aside>
    </div>
  </section>
</template>

<script setup lang="ts">
import type {
  AnalysisResult,
  Attachment,
  AttachmentInput,
  BrainCatalog,
  ChatMessage,
  CompanionSettings,
  OutboundPreview,
  ProviderCapabilities,
  ProviderId,
  QueuedCaidoContext,
  SessionSummary,
  TaskMode,
  Verdict,
} from "backend/src/types";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";

import SafeMarkdown from "../components/SafeMarkdown.vue";
import { useConfirm } from "../plugins/confirm";
import { useAPI, useSDK } from "../sdk";

const {
  projectId,
  sessionId = undefined,
  queuedContext = undefined,
  settingsRevision = 0,
  brainSkillId = "AUTO",
} = defineProps<{
  projectId: string;
  sessionId?: string;
  queuedContext?: QueuedCaidoContext;
  settingsRevision?: number;
  brainSkillId?: string;
}>();

const emit = defineEmits<{
  launch: [payload: { sessionId?: string }];
  brainChange: [skillId: string];
}>();

const api = useAPI();
const sdk = useSDK();
const confirm = useConfirm();

const modes: { id: TaskMode; label: string }[] = [
  { id: "EXPLAIN", label: "Explain request" },
  { id: "SECURITY_REVIEW", label: "Security review" },
  { id: "FALSE_POSITIVE_CHECK", label: "False-positive check" },
  { id: "WHAT_SHOULD_I_TEST", label: "What should I test" },
  { id: "CHAT", label: "Chat" },
];

const providers: { id: ProviderId; label: string }[] = [
  { id: "OLLAMA", label: "Ollama (local)" },
  { id: "CODEX", label: "Codex CLI (cloud)" },
  { id: "QWEN", label: "Qwen CLI (cloud)" },
  { id: "CLAUDE", label: "OpenClaude (cloud)" },
];

const taskMode = ref<TaskMode>("EXPLAIN");
const provider = ref<ProviderId>("OLLAMA");
const model = ref<string>("qwen2.5:7b");
const draft = ref<string>("");
const attachments = ref<
  Array<{
    id: string;
    name: string;
    content: string;
    byteLength: number;
    kind: "REQUEST" | "RESPONSE";
    requestId: string;
  }>
>([]);
const messages = ref<ChatMessage[]>([]);
const sessionAttachments = ref<Attachment[]>([]);
const sending = ref<boolean>(false);
const fileInput = ref<HTMLInputElement>();
const scrollEl = ref<HTMLElement>();
const analysisEl = ref<HTMLElement>();
const analysisScrollEl = ref<HTMLElement>();
const analysisExpanded = ref<boolean>(false);
const selectedAnalysisMessageId = ref<string | undefined>(undefined);
const activeSessionId = ref<string | undefined>(sessionId);
const loadedSession = ref<SessionSummary | undefined>(undefined);
const settings = ref<CompanionSettings | undefined>(undefined);
const capabilities = ref<ProviderCapabilities | undefined>(undefined);
const brainCatalog = ref<BrainCatalog | undefined>(undefined);
const outboundPreview = ref<OutboundPreview | undefined>(undefined);
const previewSignature = ref<string | undefined>(undefined);
const notice = ref<string>("");
const copiedMessageId = ref<string | undefined>(undefined);

const modelsForSelected = computed<string[]>(() => {
  const discovered =
    capabilities.value?.providers.find(
      (entry) => entry.provider === provider.value,
    )?.models ?? [];
  return [...new Set([model.value, ...discovered].filter(Boolean))];
});
const modelOptionsForSelected = computed(() => {
  const health = capabilities.value?.providers.find(
    (entry) => entry.provider === provider.value,
  );
  const options =
    health?.modelOptions ??
    modelsForSelected.value.map((value) => ({ value, label: value }));
  return [
    ...new Map(
      [{ value: model.value, label: model.value }, ...options]
        .filter((entry) => entry.value)
        .map((entry) => [entry.value, entry]),
    ).values(),
  ];
});
const latestAnalysis = computed(() => {
  const selected = messages.value.find(
    (message) => message.id === selectedAnalysisMessageId.value,
  );
  if (selected?.metadata?.finding !== undefined)
    return selected.metadata.finding;
  return [...messages.value]
    .reverse()
    .find((message) => message.metadata?.finding !== undefined)?.metadata
    ?.finding;
});

const selectedHealth = computed(() =>
  capabilities.value?.providers.find(
    (entry) => entry.provider === provider.value,
  ),
);

const previewRedactionTotal = computed<number>(() => {
  const preview = outboundPreview.value;
  if (preview === undefined) return 0;
  const promptCount = (
    preview.promptRedacted.match(/<redacted:[a-z-]+:\d+>/g) ?? []
  ).length;
  return (
    promptCount +
    preview.attachments.reduce(
      (total, attachment) => total + attachment.redaction.total,
      0,
    )
  );
});

function assistantLabel(message: ChatMessage): string {
  if (message.metadata?.provider !== undefined)
    return `Assistant (${message.metadata.provider})`;
  return "Assistant";
}

function formatDate(value: string): string {
  try {
    return new Date(value).toLocaleTimeString();
  } catch {
    return value;
  }
}

function verdictLabel(verdict: Verdict): string {
  if (verdict === "likely_valid") return "Likely valid";
  if (verdict === "likely_false_positive") return "Likely false positive";
  return "Inconclusive";
}

function verdictClass(verdict: Verdict): string {
  if (verdict === "likely_valid") return "valid";
  if (verdict === "likely_false_positive") return "false-positive";
  return "inconclusive";
}

function confidenceLabel(analysis: AnalysisResult): string {
  return analysis.source === "fallback" ? "N/A" : `${analysis.confidence}%`;
}

function assessmentSourceLabel(source: AnalysisResult["source"]): string {
  if (source === "fallback") return "Not scored · no verdict returned";
  if (source === "markdown") return "Confidence · parsed from response";
  return "Confidence · structured result";
}

function brainSelectionChanged(event: Event): void {
  const target = event.target as HTMLSelectElement;
  emit("brainChange", target.value);
  invalidatePreview();
}

function openAnalysis(messageId: string): void {
  selectedAnalysisMessageId.value = messageId;
  void nextTick(() => {
    if (analysisEl.value === undefined) return;
    analysisScrollEl.value?.scrollTo({ top: 0 });
    if (window.innerWidth <= 850) {
      analysisEl.value.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

function toggleAnalysisExpanded(): void {
  analysisExpanded.value = !analysisExpanded.value;
  void nextTick(() => analysisScrollEl.value?.focus({ preventScroll: true }));
}

function closeAnalysisOnEscape(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !analysisExpanded.value) return;
  analysisExpanded.value = false;
}

function followUpForStep(order: number, title: string, details: string): void {
  followUp(`Step ${order}: ${title}\n${details}\n\nResult / notes: `);
}

async function copyMessage(message: ChatMessage): Promise<void> {
  try {
    if (navigator.clipboard?.writeText !== undefined) {
      await navigator.clipboard.writeText(message.content);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = message.content;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.append(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      if (!copied) throw new Error("Browser denied clipboard access");
    }
    copiedMessageId.value = message.id;
    window.setTimeout(() => {
      if (copiedMessageId.value === message.id)
        copiedMessageId.value = undefined;
    }, 1_800);
  } catch (error) {
    notice.value = `Copy failed: ${safeMessage(error)}`;
  }
}

function invalidatePreview(): void {
  outboundPreview.value = undefined;
  previewSignature.value = undefined;
  notice.value = "";
}

function attachmentTitle(entry: {
  kind: string;
  requestId: string;
  content: string;
}): string {
  const firstLine = entry.content.split(/\r?\n/, 1)[0]?.trim() ?? "";
  return entry.requestId + " — " + (firstLine || entry.kind);
}

function attachmentPreview(content: string): string {
  const limit = 20_000;
  return content.length <= limit
    ? content
    : content.slice(0, limit) +
        "\n\n… " +
        (content.length - limit) +
        " more characters";
}

function formatBytes(value: number): string {
  if (value < 1024) return value + " B";
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + " KB";
  return (value / (1024 * 1024)).toFixed(1) + " MB";
}

function removeAttachment(id: string): void {
  attachments.value = attachments.value.filter((entry) => entry.id !== id);
  invalidatePreview();
  notice.value =
    attachments.value.length + " Caido item(s) ready for analysis.";
}

function providerChanged(): void {
  model.value = providerDefaultModel(provider.value);
  invalidatePreview();
  if (selectedHealth.value?.available === false) {
    notice.value =
      selectedHealth.value.reason ?? "This provider is not available.";
  }
}

function providerUnavailable(id: ProviderId): boolean {
  return (
    capabilities.value?.providers.find((entry) => entry.provider === id)
      ?.available === false
  );
}

function providerLabel(entry: { id: ProviderId; label: string }): string {
  return providerUnavailable(entry.id)
    ? `${entry.label} — unavailable`
    : entry.label;
}

function providerDefaultModel(id: ProviderId): string {
  const current = settings.value;
  if (current === undefined) return "";
  if (id === "OLLAMA") return current.ollamaModel;
  if (id === "CODEX") return current.codexModel;
  if (id === "QWEN") return current.qwenModel;
  return current.claudeModel;
}

function triggerFile(): void {
  fileInput.value?.click();
}

async function attachFiles(event: Event): Promise<void> {
  const target = event.target as HTMLInputElement;
  const files = target.files;
  if (files === null || files.length === 0) return;
  for (const file of Array.from(files)) {
    const text = await file.text();
    attachments.value.push({
      id: `${file.name}_${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      content: text,
      byteLength: file.size,
      kind: "REQUEST",
      requestId: file.name,
    });
  }
  target.value = "";
  invalidatePreview();
}

function attachmentInputs(): AttachmentInput[] {
  return attachments.value.map((entry) => ({
    kind: entry.kind,
    requestId: entry.requestId,
    raw: entry.content,
  }));
}

function followUp(text: string): void {
  draft.value = text;
  invalidatePreview();
}

function queueSelectedContext(context: QueuedCaidoContext): void {
  for (const entry of context.attachments) {
    const id = `${context.id}:${entry.kind}:${entry.requestId}`;
    if (attachments.value.some((item) => item.id === id)) continue;
    attachments.value.push({
      id,
      name: `${entry.kind} ${entry.requestId}`,
      content: entry.raw,
      byteLength: new TextEncoder().encode(entry.raw).length,
      kind: entry.kind,
      requestId: entry.requestId,
    });
  }
  taskMode.value = "SECURITY_REVIEW";
  invalidatePreview();
  if (draft.value.trim().length === 0) {
    draft.value = `Analyze the attached HTTP request and response as untrusted data.
Explain what the request does, identify security-relevant behavior and likely vulnerabilities, distinguish evidence from assumptions, and do not label anything confirmed from model opinion alone.
Return a verdict with confidence, supporting and contradicting evidence, missing evidence, ordered manual test steps, and tell me exactly what results I should send back for follow-up.`;
  }
  notice.value = `${context.attachments.length} Caido item(s) attached and ready for analysis.`;
}

function outboundSignature(): string {
  return JSON.stringify({
    provider: provider.value,
    brainSkillId,
    text: draft.value,
    attachments: attachments.value.map((entry) => [entry.id, entry.content]),
  });
}

async function previewOutbound(): Promise<void> {
  outboundPreview.value = await api.previewOutbound({
    provider: provider.value,
    sessionId: activeSessionId.value ?? "new-session",
    text: draft.value,
    attachments: attachmentInputs(),
    brainSkillId,
  });
  previewSignature.value = outboundSignature();
  notice.value = "Preview is current. Review it, then send when ready.";
}

async function sendMessage(): Promise<void> {
  if (sending.value) return;
  const text = draft.value.trim();
  if (text.length === 0 && attachments.value.length === 0) return;
  if (selectedHealth.value?.available === false) {
    notice.value =
      selectedHealth.value.reason ??
      "Install and configure this provider first.";
    return;
  }
  sending.value = true;
  let retry = false;
  try {
    let previewConfirmed =
      provider.value === "OLLAMA" ||
      settings.value?.requireCloudPreview === false;
    if (
      provider.value !== "OLLAMA" &&
      settings.value?.requireCloudPreview !== false
    ) {
      if (
        previewSignature.value !== outboundSignature() ||
        outboundPreview.value?.previewToken === undefined
      ) {
        await previewOutbound();
      }
      const preview = outboundPreview.value;
      const accepted = await confirm({
        title: "Review cloud payload",
        body: `The redacted payload is ready (${preview?.estimatedBytes ?? 0} bytes, ${previewRedactionTotal.value} placeholder(s)). Send it to ${provider.value} now?`,
        confirmLabel: "Send redacted payload",
        cancelLabel: "Review first",
      });
      if (!accepted.confirmed) return;
      previewConfirmed = true;
    }
    const current = await ensureSession(text);
    if (
      current.provider !== provider.value ||
      current.model !== (model.value || undefined) ||
      current.taskMode !== taskMode.value
    ) {
      const switched = await api.switchSessionProvider(
        current.id,
        provider.value,
        model.value.length > 0 ? model.value : undefined,
        taskMode.value,
      );
      if (switched !== undefined) loadedSession.value = switched;
    }
    const previewToken = outboundPreview.value?.previewToken;
    invalidatePreview();
    notice.value = `Generating with ${provider.value}${model.value ? ` / ${model.value}` : ""}…`;
    await api.sendMessage(projectId, {
      sessionId: current.id,
      text,
      attachments: attachmentInputs(),
      taskMode: taskMode.value,
      model: model.value.length > 0 ? model.value : undefined,
      previewToken,
      previewConfirmed,
      brainSkillId,
    });
    await loadSession(current.id);
    draft.value = "";
    attachments.value = [];
    notice.value =
      "Response received from " +
      provider.value +
      (model.value ? " / " + model.value : "") +
      ".";
    scrollToBottom();
  } catch (error) {
    sdk.log.error(`send failed: ${safeMessage(error)}`);
    const accepted = await confirm({
      title: "Send failed",
      body: `${safeMessage(error)}\n\nRetry this turn?`,
      confirmLabel: "Retry",
      cancelLabel: "Dismiss",
    });
    retry = accepted.confirmed;
  } finally {
    sending.value = false;
    if (retry) window.setTimeout(() => void sendMessage(), 0);
  }
}

async function cancelCurrent(): Promise<void> {
  const current = activeSessionId.value;
  if (current === undefined) return;
  try {
    await api.cancelTurn(current);
  } catch {
    /* ignore */
  }
  sending.value = false;
}

function scrollToBottom(): void {
  void nextTick(() => {
    scrollEl.value?.scrollTo({
      top: scrollEl.value.scrollHeight,
      behavior: "smooth",
    });
  });
}

function safeMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function ensureSession(firstMessage: string): Promise<SessionSummary> {
  if (loadedSession.value !== undefined) return loadedSession.value;
  const created = await api.createSession(projectId, {
    title: firstMessage.slice(0, 80) || "Attachment review",
    taskMode: taskMode.value,
    provider: provider.value,
    language: settings.value?.defaultLanguage ?? "AUTO",
    model: model.value.length > 0 ? model.value : undefined,
  });
  activeSessionId.value = created.id;
  loadedSession.value = created;
  emit("launch", { sessionId: created.id });
  return created;
}

async function loadSession(id: string): Promise<void> {
  const detail = await api.getSession(id);
  if (detail === undefined || detail.session.projectId !== projectId) {
    activeSessionId.value = undefined;
    loadedSession.value = undefined;
    messages.value = [];
    sessionAttachments.value = [];
    selectedAnalysisMessageId.value = undefined;
    return;
  }
  activeSessionId.value = id;
  loadedSession.value = detail.session;
  messages.value = detail.messages;
  sessionAttachments.value = detail.attachments;
  selectedAnalysisMessageId.value = [...detail.messages]
    .reverse()
    .find((message) => message.metadata?.finding !== undefined)?.id;
  taskMode.value = detail.session.taskMode;
  provider.value = detail.session.provider;
  model.value = detail.session.model ?? "";
  scrollToBottom();
}

watch(
  () => sessionId,
  (value) => {
    if (value === undefined) return;
    void loadSession(value).catch((error: unknown) => {
      sdk.log.error(`load session failed: ${safeMessage(error)}`);
    });
  },
);

watch(taskMode, (value) => {
  document.title = `AI Companion — ${value}`;
});

watch(
  () => queuedContext,
  (value) => {
    if (value !== undefined) queueSelectedContext(value);
  },
);

watch(
  () => settingsRevision,
  () => {
    void applySavedDefaults().catch((error: unknown) => {
      notice.value = `Could not apply saved settings: ${safeMessage(error)}`;
    });
  },
);

async function applySavedDefaults(): Promise<void> {
  settings.value = await api.getSettings();
  [capabilities.value, brainCatalog.value] = await Promise.all([
    api.listCapabilities().catch(() => undefined),
    api.listBrainCatalog().catch(() => undefined),
  ]);
  provider.value = settings.value.defaultProvider;
  model.value = providerDefaultModel(provider.value);
  invalidatePreview();
  notice.value = `Using saved default: ${provider.value}${model.value ? ` / ${model.value}` : ""}.`;
}

onMounted(async () => {
  window.addEventListener("keydown", closeAnalysisOnEscape);
  settings.value = await api.getSettings();
  provider.value = settings.value.defaultProvider;
  model.value = providerDefaultModel(provider.value);
  [capabilities.value, brainCatalog.value] = await Promise.all([
    api.listCapabilities().catch(() => undefined),
    api.listBrainCatalog().catch(() => undefined),
  ]);
  const discoveredModels = selectedHealth.value?.models ?? [];
  if (
    provider.value === "OLLAMA" &&
    discoveredModels.length > 0 &&
    !discoveredModels.includes(model.value)
  ) {
    model.value = discoveredModels[0] ?? model.value;
  }
  if (selectedHealth.value?.available === false) {
    notice.value = selectedHealth.value.reason ?? "Provider unavailable.";
  }
  if (activeSessionId.value !== undefined) {
    await loadSession(activeSessionId.value);
  }
  if (queuedContext !== undefined) queueSelectedContext(queuedContext);
  scrollToBottom();
});

onUnmounted(() => {
  window.removeEventListener("keydown", closeAnalysisOnEscape);
});
</script>

<style scoped>
.chat-root {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: #080d13;
}
.chat-toolbar {
  border-bottom: 1px solid var(--ai-border, #30363d);
  padding: 9px 16px;
  background: rgba(8, 13, 19, 0.96);
}
.chat-toolbar-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.chat-select,
.chat-button {
  min-height: 34px;
  background: linear-gradient(180deg, #121923, #0e151e);
  color: var(--ai-text, #e6edf3);
  border: 1px solid #293545;
  border-radius: 7px;
  padding: 5px 11px;
  font-size: 0.78rem;
  cursor: pointer;
  transition:
    background 120ms ease,
    border 120ms ease;
}
.chat-select {
  color-scheme: dark;
  background-color: #101823 !important;
  color: #e7edf5 !important;
}
.chat-select option,
.chat-select optgroup {
  background: #101823 !important;
  color: #e7edf5 !important;
}
.chat-select option:disabled {
  color: #69788a !important;
}
.brain-select {
  max-width: 210px;
  border-color: rgba(139, 92, 246, 0.58);
}
.chat-button:hover {
  border-color: #3e6798;
  background: rgba(56, 139, 253, 0.13);
}
.chat-button.ghost {
  background: transparent;
}
.chat-button.primary {
  background: #238636;
  border-color: rgba(46, 160, 67, 0.7);
}
.chat-button.primary:hover {
  background: #2ea043;
}
.chat-button.danger {
  background: #b62324;
  border-color: #f85149;
}
.chat-button.danger:hover {
  background: #da3633;
}
.chat-hidden {
  display: none;
}
.chat-notice {
  margin: 9px 0 0;
  color: #d29922;
  font-size: 0.8rem;
}
.attachment-tray {
  display: grid;
  gap: 9px;
}
.attachment-tray-header,
.attachment-card-header {
  display: flex;
  align-items: center;
  gap: 8px;
}
.attachment-tray-header {
  padding: 2px 1px;
}
.attachment-tray-header > div:not(.attachment-icon) {
  display: grid;
  gap: 2px;
}
.attachment-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border: 1px solid #2b3746;
  border-radius: 9px;
  background: #151e29;
  color: #b6c8dc;
  font-size: 1.2rem;
}
.attachment-subtitle {
  color: var(--ai-muted, #8b949e);
  font-size: 0.7rem;
}
.attachment-card-header strong {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.attachment-card {
  border: 1px solid #293545;
  border-radius: 9px;
  background: linear-gradient(135deg, #131c26, #0e151d);
  padding: 11px 12px;
  font-size: 0.78rem;
}
.attachment-card details,
.session-attachment {
  margin-top: 7px;
}
.attachment-card summary,
.session-attachment summary {
  color: #58a6ff;
  cursor: pointer;
}
.attachment-card pre,
.session-attachment pre {
  max-height: 220px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--ai-surface-deep, #0d1117);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 5px;
  padding: 8px;
  font:
    0.75rem/1.45 ui-monospace,
    SFMono-Regular,
    Menlo,
    monospace;
}
.attachment-warning {
  color: var(--ai-muted, #8b949e);
  font-size: 0.72rem;
  margin: 0;
}
.danger-text {
  color: #f85149;
}
.redaction-preview {
  background: linear-gradient(
    135deg,
    rgba(116, 139, 173, 0.11),
    rgba(12, 17, 23, 0.88)
  );
  border: 1px solid #2d3948;
  border-radius: 9px;
  padding: 11px 13px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
  color: var(--ai-muted, #afb8c1);
}
.redaction-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 7px;
}
.redaction-icon {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid #66788e;
  border-radius: 7px;
  color: #b8c9dc;
}
.redaction-preview pre {
  white-space: pre-wrap;
  word-break: break-all;
  margin: 4px 0;
}
.brain-preview {
  margin: 6px 0;
  color: #b69cff;
  font-size: 0.7rem;
}
.chat-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background:
    radial-gradient(
      circle at 12% 0%,
      rgba(56, 139, 253, 0.055),
      transparent 34%
    ),
    var(--ai-bg, #0d1117);
}
.chat-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(360px, 0.9fr) minmax(440px, 1.1fr);
  gap: 14px;
  padding: 14px 20px 16px;
}
.conversation-panel {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #2b3745;
  border-radius: 10px;
  background: #0b1118;
}
.analysis-panel {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #2b3745;
  border-radius: 10px;
  padding: 16px 18px;
  background: linear-gradient(
    180deg,
    rgba(56, 139, 253, 0.06),
    rgba(13, 17, 23, 0.55)
  );
  font-size: 0.8rem;
  user-select: text;
}
.analysis-panel.expanded {
  position: absolute;
  inset: 8px;
  z-index: 50;
  width: auto;
  height: auto;
  max-height: none;
  border-color: #3b4c60;
  background: #080e15;
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.68);
}
.analysis-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  touch-action: pan-y;
  padding: 0 7px 12px 0;
}
.analysis-scroll:focus {
  outline: none;
}
.analysis-scroll::-webkit-scrollbar {
  width: 10px;
}
.analysis-scroll::-webkit-scrollbar-track {
  background: rgba(8, 13, 19, 0.45);
  border-radius: 999px;
}
.analysis-scroll::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: #3a4c60;
  background-clip: padding-box;
}
.analysis-scroll::-webkit-scrollbar-thumb:hover {
  background: #526b86;
  background-clip: padding-box;
}
.analysis-panel h3,
.analysis-panel h4 {
  margin: 0 0 8px;
}
.analysis-panel section {
  margin-top: 14px;
}
.analysis-panel ul {
  padding-left: 18px;
}
.analysis-header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--ai-border, #30363d);
}
.analysis-header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.expand-analysis {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid #344153;
  border-radius: 6px;
  background: #111923;
  color: #d8e4f1;
  font-size: 1rem;
  cursor: pointer;
}
.expand-analysis:hover {
  border-color: #4c9aff;
  background: rgba(76, 154, 255, 0.1);
}
.analysis-header h3 {
  margin: 2px 0 0;
  font-size: 1rem;
}
.analysis-eyebrow {
  display: block;
  color: #79c0ff;
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.12em;
}
.status-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #3fb950;
  box-shadow: 0 0 12px rgba(63, 185, 80, 0.8);
}
.analysis-verdict {
  display: grid;
  grid-template-columns: auto minmax(120px, 0.45fr) minmax(180px, 1fr);
  align-items: center;
  gap: 18px;
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid rgba(210, 153, 34, 0.35);
  border-radius: 9px;
  background: rgba(210, 153, 34, 0.075);
}
.analysis-verdict strong {
  display: block;
  margin-top: 3px;
  font-size: 0.9rem;
}
.analysis-verdict > p {
  margin: 0;
  color: #c8d3df;
  line-height: 1.5;
  white-space: pre-wrap;
}
.verdict-copy > span:last-child {
  display: block;
  margin-top: 3px;
  color: var(--ai-muted, #8e9cad);
}
.analysis-verdict.valid {
  border-color: rgba(63, 185, 80, 0.45);
  background: rgba(63, 185, 80, 0.08);
}
.analysis-verdict.false-positive {
  border-color: rgba(88, 166, 255, 0.45);
  background: rgba(88, 166, 255, 0.08);
}
.confidence-ring {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border: 3px solid rgba(121, 192, 255, 0.65);
  border-radius: 50%;
  font-size: 0.72rem;
  font-weight: 700;
}
.confidence-ring.unscored {
  border-color: #647386;
  color: #93a2b3;
}
.analysis-matrix {
  overflow: hidden;
  margin-top: 10px;
  border: 1px solid #2b3745;
  border-radius: 9px;
  background: rgba(8, 14, 21, 0.48);
}
.analysis-panel .analysis-row {
  display: grid;
  grid-template-columns: minmax(150px, 28%) minmax(0, 1fr);
  margin: 0;
  border-bottom: 1px solid #293544;
}
.analysis-panel .analysis-row:last-child {
  border-bottom: 0;
}
.analysis-row > h4 {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 0;
  padding: 12px;
  border-right: 1px solid #293544;
  color: #e7edf5;
  line-height: 1.35;
}
.analysis-row > :not(h4) {
  margin: 0;
  padding: 10px 14px;
}
.analysis-row :is(ul, ol) {
  padding-inline-start: 32px;
}
.analysis-row li {
  margin: 3px 0;
  color: #c1ccd8;
  line-height: 1.45;
}
.row-icon {
  display: inline-grid;
  flex: 0 0 21px;
  place-items: center;
  width: 21px;
  height: 21px;
  border: 1px solid #687a90;
  border-radius: 50%;
  color: #a9b8ca;
  font-size: 0.66rem;
}
.supporting-row .row-icon {
  border-color: #3fb950;
  color: #3fb950;
}
.contradicting-row .row-icon {
  border-color: #f05b46;
  color: #f05b46;
}
.missing-row .row-icon {
  border-color: #d29922;
  color: #d29922;
}
.steps-row .row-icon,
.follow-up-row .row-icon {
  border-color: #2f81f7;
  color: #58a6ff;
}
.empty-evidence {
  color: #788899;
  font-style: italic;
}
.row-follow-up {
  width: 100%;
  border: 0;
  background: transparent;
  color: #c8d3df;
  padding: 2px 0;
  text-align: inherit;
  cursor: pointer;
}
.row-follow-up strong,
.row-follow-up span {
  display: block;
}
.row-follow-up strong {
  color: #e7edf5;
}
.row-follow-up:hover,
.row-follow-up:hover strong {
  color: #79c0ff;
}
.row-follow-up.question {
  padding: 3px 0;
  line-height: 1.45;
}
.row-follow-up .inline-action {
  display: inline;
  margin-inline-start: 5px;
  color: #58a6ff;
  font-size: 0.68rem;
}
.analysis-summary {
  padding: 10px 11px;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.025);
  line-height: 1.55;
  white-space: pre-wrap;
}
.evidence-grid {
  display: grid;
  gap: 8px;
}
.analysis-panel .evidence-card {
  margin-top: 0;
  padding: 9px 10px;
  border: 1px solid var(--ai-border, #30363d);
  border-left-width: 3px;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.018);
}
.evidence-card.positive {
  border-left-color: #3fb950;
}
.evidence-card.negative {
  border-left-color: #f85149;
}
.evidence-card.warning {
  border-left-color: #d29922;
}
.evidence-card ul {
  margin-bottom: 0;
}
.analysis-step {
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 6px;
  padding: 8px;
  margin: 6px 0;
}
.analysis-step p {
  white-space: pre-wrap;
}
.analysis-question {
  display: block;
  width: 100%;
  text-align: left;
  margin: 5px 0;
  padding: 7px;
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 5px;
  background: var(--ai-surface, #161b22);
  color: inherit;
  cursor: pointer;
}
.analysis-actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 0;
  padding-top: 16px;
  border-top: 1px solid var(--ai-border, #30363d);
}
.analysis-action {
  border: 1px solid #315b91;
  border-radius: 6px;
  background: #0c1420;
  color: #dbe9f8;
  padding: 8px 11px;
  cursor: pointer;
}
.analysis-action:hover {
  background: rgba(47, 129, 247, 0.13);
  border-color: #4d88d2;
}
.analysis-action.push-right {
  margin-left: auto;
  border-color: #374250;
}
.link-button {
  border: 0;
  background: transparent;
  color: #58a6ff;
  cursor: pointer;
  padding: 0 3px;
}
@media (max-width: 850px) {
  .chat-body {
    grid-template-columns: 1fr;
    overflow-y: auto;
    padding: 10px;
  }
  .analysis-panel {
    min-height: 420px;
    max-height: min(70vh, 720px);
    overflow: hidden;
    border-top: 1px solid var(--ai-border, #30363d);
    border-left: 0;
  }
  .analysis-panel.expanded {
    inset: 4px;
    min-height: 0;
    max-height: none;
    border-left: 1px solid #3b4c60;
  }
  .analysis-verdict {
    grid-template-columns: auto 1fr;
  }
  .analysis-verdict > p {
    grid-column: 1 / -1;
  }
  .analysis-panel .analysis-row {
    grid-template-columns: 1fr;
  }
  .analysis-row > h4 {
    border-right: 0;
    border-bottom: 1px solid rgba(41, 53, 68, 0.7);
  }
}
.chat-empty {
  margin: auto;
  text-align: center;
  color: var(--ai-muted, #afb8c1);
  max-width: 360px;
}
.chat-empty h2 {
  font-size: 1.1rem;
  margin: 0 0 8px;
}
.chat-message {
  position: relative;
  border: 1px solid var(--ai-border, #30363d);
  background: rgba(22, 27, 34, 0.94);
  border-radius: 10px;
  padding: 13px 15px;
  box-shadow: 0 5px 18px rgba(0, 0, 0, 0.14);
  user-select: text;
}
.chat-message.user {
  background: rgba(56, 139, 253, 0.08);
}
.chat-message.assistant {
  border-color: rgba(63, 185, 80, 0.3);
  background: linear-gradient(
    135deg,
    rgba(46, 160, 67, 0.075),
    rgba(22, 27, 34, 0.96) 38%
  );
}
.chat-message.action {
  border-color: #d29922;
  background: rgba(210, 153, 34, 0.06);
}
.chat-message-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(139, 148, 158, 0.16);
}
.message-identity,
.message-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.message-identity > div {
  display: grid;
}
.message-avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid rgba(88, 166, 255, 0.45);
  border-radius: 8px;
  background: rgba(88, 166, 255, 0.12);
  color: #79c0ff;
  font-size: 0.68rem;
  font-weight: 800;
}
.assistant .message-avatar {
  border-color: rgba(63, 185, 80, 0.48);
  background: rgba(63, 185, 80, 0.12);
  color: #7ee787;
}
.message-model {
  max-width: 270px;
  overflow: hidden;
  color: var(--ai-muted, #8b949e);
  font-size: 0.65rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.copy-button {
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--ai-muted, #afb8c1);
  padding: 4px 7px;
  font-size: 0.7rem;
  cursor: pointer;
}
.copy-button:hover {
  border-color: var(--ai-border, #30363d);
  background: rgba(88, 166, 255, 0.09);
  color: #e6edf3;
}
.chat-message-body {
  white-space: pre-wrap;
  margin: 10px 0 6px;
  cursor: text;
  user-select: text;
}
.result-content {
  white-space: normal;
}
.chat-message ::selection,
.analysis-panel ::selection,
.attachment-card ::selection {
  background: rgba(88, 166, 255, 0.42);
  color: #ffffff;
}
.chat-message-footer {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.open-analysis-button {
  margin-left: auto;
  border: 1px solid rgba(47, 129, 247, 0.5);
  border-radius: 5px;
  background: rgba(47, 129, 247, 0.08);
  color: #79c0ff;
  padding: 3px 7px;
  font-size: 0.68rem;
  cursor: pointer;
}
.open-analysis-button:hover {
  background: rgba(47, 129, 247, 0.18);
}
.badge {
  display: inline-flex;
  align-items: center;
  background: rgba(56, 139, 253, 0.15);
  color: var(--ai-text, #e6edf3);
  border-radius: 4px;
  font-size: 0.7rem;
  padding: 2px 6px;
}
.badge.dim {
  color: var(--ai-muted, #8b949e);
}
.brain-badge {
  border: 1px solid rgba(139, 92, 246, 0.38);
  background: rgba(139, 92, 246, 0.12);
  color: #c7b6ff;
}
.chat-input {
  margin: 0 12px 12px;
  border: 1px solid #2f81f7;
  border-radius: 10px;
  padding: 8px 10px;
  background: linear-gradient(180deg, #0d141d, #0a1017);
  box-shadow: 0 0 0 1px rgba(47, 129, 247, 0.08);
}
.chat-input textarea {
  width: 100%;
  background: var(--ai-surface, #161b22);
  color: var(--ai-text, #e6edf3);
  min-height: 46px;
  max-height: 120px;
  border: 0;
  border-radius: 0;
  padding: 2px 3px 5px;
  outline: none;
  background: transparent;
  resize: vertical;
  font: inherit;
}
.chat-input-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}
.composer-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.composer-tool {
  display: grid;
  place-items: center;
  width: 27px;
  height: 27px;
  border: 1px solid #2c3948;
  border-radius: 6px;
  background: #0d151f;
  color: #b9c7d7;
  cursor: pointer;
}
.composer-tools .dim {
  margin-left: 4px;
}
.send-button {
  min-width: 92px;
  font-weight: 700;
}
.action-card {
  border-radius: 6px;
  border: 1px solid #d29922;
  padding: 8px;
  background: rgba(210, 153, 34, 0.04);
}
.action-card footer {
  margin-top: 8px;
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}
</style>
