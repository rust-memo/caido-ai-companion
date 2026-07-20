<template>
  <section class="sessions-root">
    <header class="sessions-toolbar">
      <input
        v-model="filter"
        class="sessions-search"
        type="search"
        placeholder="Filter by title…"
        @input="reload"
      />
      <button
        class="sessions-button primary"
        type="button"
        @click="openCreate = true"
      >
        New session
      </button>
    </header>

    <main class="sessions-list">
      <article
        v-for="s in items"
        :key="s.id"
        class="sessions-card"
        :class="{ active: s.id === activeSessionId }"
        @click="$emit('launch', { sessionId: s.id })"
      >
        <header>
          <h3>{{ s.title }}</h3>
          <span class="badge">{{ s.taskMode }}</span>
          <span class="badge">{{ s.provider }}</span>
          <span v-if="s.model !== undefined" class="badge dim">{{
            s.model
          }}</span>
        </header>
        <p class="dim">
          {{ s.messageCount }} message(s) ·
          {{ s.attachmentCount }} attachment(s) · updated
          {{ formatDate(s.updatedAt) }}
        </p>
        <footer>
          <button
            class="sessions-button ghost"
            type="button"
            @click.stop="open(s, 'clone')"
          >
            Clone
          </button>
          <button
            class="sessions-button"
            type="button"
            @click.stop="open(s, 'rename')"
          >
            Rename
          </button>
          <button
            class="sessions-button ghost"
            type="button"
            @click.stop="open(s, 'switch')"
          >
            Switch provider
          </button>
          <button
            class="sessions-button danger"
            type="button"
            @click.stop="remove(s.id)"
          >
            Delete
          </button>
        </footer>
      </article>
      <p v-if="items.length === 0" class="sessions-empty">
        No sessions yet. Create one to start chatting with the companion.
      </p>
    </main>

    <dialog
      v-if="openCreate"
      class="sessions-dialog"
      @close="openCreate = false"
    >
      <h3>New session</h3>
      <label>
        Title
        <input v-model="draftTitle" type="text" maxlength="200" />
      </label>
      <label>
        Mode
        <select v-model="draftMode">
          <option value="EXPLAIN">Explain</option>
          <option value="SECURITY_REVIEW">Security review</option>
          <option value="FALSE_POSITIVE_CHECK">False positive check</option>
          <option value="WHAT_SHOULD_I_TEST">What should I test</option>
          <option value="CHAT">Chat</option>
        </select>
      </label>
      <label>
        Provider
        <select v-model="draftProvider" @change="draftProviderChanged">
          <option value="OLLAMA">Ollama</option>
          <option value="CODEX">Codex</option>
          <option value="QWEN">Qwen</option>
          <option value="CLAUDE">OpenClaude</option>
        </select>
      </label>
      <label>
        Model
        <select v-model="draftModel">
          <option value="">Use provider default</option>
          <option
            v-for="model in modelsFor(draftProvider, draftModel)"
            :key="model"
            :value="model"
          >
            {{ model }}
          </option>
        </select>
      </label>
      <label>
        Language
        <select v-model="draftLanguage">
          <option value="AUTO">Auto</option>
          <option value="EN">English</option>
          <option value="AR">Arabic</option>
        </select>
      </label>
      <footer>
        <button
          class="sessions-button ghost"
          type="button"
          @click="openCreate = false"
        >
          Cancel
        </button>
        <button
          class="sessions-button primary"
          type="button"
          @click="createSession"
        >
          Create
        </button>
      </footer>
    </dialog>

    <dialog
      v-if="editMode !== undefined && editingSession !== undefined"
      class="sessions-dialog"
      @close="cancelEdit"
    >
      <h3>{{ editTitle }}</h3>
      <label v-if="editMode === 'rename'">
        Title
        <input v-model="renameDraft" type="text" maxlength="240" />
      </label>
      <template v-else-if="editMode === 'switch'">
        <label>
          Provider
          <select
            v-model="switchDraft.provider"
            @change="switchProviderChanged"
          >
            <option value="OLLAMA">Ollama</option>
            <option value="CODEX">Codex CLI</option>
            <option value="QWEN">Qwen CLI</option>
            <option value="CLAUDE">OpenClaude</option>
          </select>
        </label>
        <label>
          Model
          <select v-model="switchDraft.model">
            <option value="">Use provider default</option>
            <option
              v-for="model in modelsFor(
                switchDraft.provider,
                switchDraft.model,
              )"
              :key="model"
              :value="model"
            >
              {{ model }}
            </option>
          </select>
        </label>
      </template>
      <p v-else class="dim">Create a deep copy of this session?</p>
      <footer>
        <button class="sessions-button ghost" type="button" @click="cancelEdit">
          Cancel
        </button>
        <button
          class="sessions-button primary"
          type="button"
          @click="commitEdit"
        >
          Confirm
        </button>
      </footer>
    </dialog>
  </section>
</template>

<script setup lang="ts">
import type {
  CompanionSettings,
  Language,
  ProviderCapabilities,
  ProviderId,
  SessionSummary,
  TaskMode,
} from "backend/src/types";
import { computed, onMounted, ref } from "vue";

import { useConfirm } from "../plugins/confirm";
import { useAPI } from "../sdk";

const { projectId, activeSessionId = undefined } = defineProps<{
  projectId: string;
  activeSessionId?: string;
}>();

defineEmits<{ launch: [payload: { sessionId?: string }] }>();

const api = useAPI();
const confirm = useConfirm();

const items = ref<SessionSummary[]>([]);
const filter = ref<string>("");
const openCreate = ref<boolean>(false);
const editMode = ref<"rename" | "clone" | "switch" | undefined>(undefined);
const editingSession = ref<SessionSummary | undefined>(undefined);

const draftTitle = ref<string>("");
const draftMode = ref<TaskMode>("CHAT");
const draftProvider = ref<ProviderId>("OLLAMA");
const draftModel = ref<string>("");
const draftLanguage = ref<Language>("AUTO");
const capabilities = ref<ProviderCapabilities | undefined>(undefined);
const settings = ref<CompanionSettings | undefined>(undefined);

const renameDraft = ref<string>("");
const switchDraft = ref<{ provider: ProviderId; model: string }>({
  provider: "OLLAMA",
  model: "",
});

const editTitle = computed(() => {
  switch (editMode.value) {
    case "rename":
      return "Rename session";
    case "clone":
      return "Clone session";
    case "switch":
      return "Switch provider";
    default:
      return "";
  }
});

async function reload(): Promise<void> {
  try {
    const page = await api.listSessions(projectId, {
      offset: 0,
      limit: 50,
      search: filter.value,
    });
    items.value = page.items;
  } catch (error) {
    items.value = [];
    throw error;
  }
}

async function createSession(): Promise<void> {
  await api.createSession(projectId, {
    title: draftTitle.value.length > 0 ? draftTitle.value : "Untitled session",
    taskMode: draftMode.value,
    provider: draftProvider.value,
    language: draftLanguage.value,
    model: draftModel.value || undefined,
  });
  openCreate.value = false;
  await reload();
  draftTitle.value = "";
  draftMode.value = "CHAT";
  draftProvider.value = "OLLAMA";
  draftModel.value = providerDefaultModel("OLLAMA");
  draftLanguage.value = "AUTO";
}

function modelsFor(provider: ProviderId, selected: string): string[] {
  const discovered =
    capabilities.value?.providers.find((entry) => entry.provider === provider)
      ?.models ?? [];
  return [...new Set([selected, ...discovered].filter(Boolean))];
}

function providerDefaultModel(provider: ProviderId): string {
  const value = settings.value;
  if (value === undefined) return "";
  if (provider === "OLLAMA") return value.ollamaModel;
  if (provider === "CODEX") return value.codexModel;
  if (provider === "QWEN") return value.qwenModel;
  return value.claudeModel;
}

function draftProviderChanged(): void {
  draftModel.value = providerDefaultModel(draftProvider.value);
}

function switchProviderChanged(): void {
  switchDraft.value.model = providerDefaultModel(switchDraft.value.provider);
}

function open(
  summary: SessionSummary,
  mode: "rename" | "clone" | "switch",
): void {
  editingSession.value = summary;
  editMode.value = mode;
  if (mode === "rename") {
    renameDraft.value = summary.title;
  } else if (mode === "switch") {
    switchDraft.value = {
      provider: summary.provider,
      model: summary.model ?? "",
    };
  }
}

function cancelEdit(): void {
  editMode.value = undefined;
  editingSession.value = undefined;
}

async function commitEdit(): Promise<void> {
  if (editingSession.value === undefined) return;
  const target = editingSession.value;
  try {
    if (editMode.value === "rename") {
      await api.renameSession(target.id, renameDraft.value);
    } else if (editMode.value === "clone") {
      await api.cloneSession(projectId, target.id);
    } else if (editMode.value === "switch") {
      await api.switchSessionProvider(
        target.id,
        switchDraft.value.provider,
        switchDraft.value.model.length > 0
          ? switchDraft.value.model
          : undefined,
        undefined,
      );
    }
  } finally {
    cancelEdit();
    await reload();
  }
}

async function remove(id: string): Promise<void> {
  const accepted = await confirm({
    title: "Delete session",
    body: "This removes the session, its messages, and its attachments. This cannot be undone.",
    confirmLabel: "Delete",
    cancelLabel: "Keep",
    danger: true,
  });
  if (!accepted.confirmed) return;
  await api.deleteSession(id);
  await reload();
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString();
}

onMounted(async () => {
  const [loadedSettings, loadedCapabilities] = await Promise.all([
    api.getSettings().catch(() => undefined),
    api.listCapabilities().catch(() => undefined),
    reload().catch(() => undefined),
  ]);
  settings.value = loadedSettings;
  capabilities.value = loadedCapabilities;
  draftProvider.value = loadedSettings?.defaultProvider ?? "OLLAMA";
  draftModel.value = providerDefaultModel(draftProvider.value);
});
</script>

<style scoped>
.sessions-root {
  padding: 12px 16px;
  height: 100%;
  overflow-y: auto;
}
.sessions-toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.sessions-search {
  flex: 1;
  background: var(--ai-surface, #161b22);
  color: var(--ai-text, #e6edf3);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 6px;
  padding: 6px 10px;
}
.sessions-button {
  background: var(--ai-surface, #161b22);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 6px;
  color: var(--ai-text, #e6edf3);
  padding: 6px 10px;
  font-size: 0.85rem;
  cursor: pointer;
  margin: 0 2px;
}
.sessions-button:hover {
  background: rgba(56, 139, 253, 0.15);
}
.sessions-button.primary {
  background: #238636;
  border-color: #2ea043;
}
.sessions-button.primary:hover {
  background: #2ea043;
}
.sessions-button.danger {
  background: #b62324;
  border-color: #f85149;
}
.sessions-button.danger:hover {
  background: #da3633;
}
.sessions-button.ghost {
  background: transparent;
}
.sessions-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sessions-card {
  background: var(--ai-surface, #161b22);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 8px;
  padding: 10px 12px;
  cursor: pointer;
  transition:
    border 120ms ease,
    background 120ms ease;
}
.sessions-card:hover {
  border-color: #58a6ff;
}
.sessions-card.active {
  border-color: #2ea043;
  background: rgba(46, 160, 67, 0.08);
}
.sessions-card header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.sessions-card header h3 {
  margin: 0;
  font-size: 0.95rem;
}
.sessions-card footer {
  margin-top: 8px;
  display: flex;
  justify-content: flex-end;
}
.badge {
  background: rgba(56, 139, 253, 0.15);
  border-radius: 4px;
  font-size: 0.7rem;
  padding: 2px 6px;
  color: var(--ai-text, #e6edf3);
}
.badge.dim {
  color: var(--ai-muted, #8b949e);
}
.dim {
  color: var(--ai-muted, #8b949e);
}
.sessions-empty {
  color: var(--ai-muted, #afb8c1);
  text-align: center;
  margin-top: 32px;
}
.sessions-dialog {
  background: var(--ai-surface, #161b22);
  color: var(--ai-text, #e6edf3);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 8px;
  padding: 16px;
  width: min(420px, 80vw);
}
.sessions-dialog label {
  display: flex;
  flex-direction: column;
  margin: 6px 0;
  font-size: 0.8rem;
}
.sessions-dialog input,
.sessions-dialog select {
  background: var(--ai-surface, #0c1117);
  color: var(--ai-text, #e6edf3);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 6px;
  padding: 6px;
  margin-top: 4px;
}
.sessions-dialog footer {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 12px;
}
</style>
