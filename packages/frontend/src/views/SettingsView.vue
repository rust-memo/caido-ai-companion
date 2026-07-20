<template>
  <section class="settings-root">
    <header class="settings-toolbar">
      <h2>Companion settings</h2>
      <button class="settings-button primary" type="button" @click="save">
        Save
      </button>
    </header>

    <form class="settings-form" @submit.prevent="save">
      <fieldset>
        <legend>Defaults</legend>
        <label>
          Default provider
          <select v-model="form.defaultProvider">
            <option value="OLLAMA">Ollama</option>
            <option value="CODEX">Codex</option>
            <option value="QWEN">Qwen</option>
            <option value="CLAUDE">OpenClaude</option>
          </select>
        </label>
        <label>
          Default language
          <select v-model="form.defaultLanguage">
            <option value="AUTO">Auto</option>
            <option value="EN">English</option>
            <option value="AR">Arabic</option>
          </select>
        </label>
        <label>
          Timeout (s)
          <input
            v-model.number="form.defaultTimeoutSeconds"
            type="number"
            min="30"
            max="1800"
          />
        </label>
        <label>
          Max input bytes
          <input
            v-model.number="form.maxInputBytes"
            type="number"
            min="65536"
          />
        </label>
        <label>
          Max output bytes
          <input
            v-model.number="form.maxOutputBytes"
            type="number"
            min="16384"
          />
        </label>
      </fieldset>
      <fieldset>
        <legend>Ollama</legend>
        <label>
          Host
          <input v-model="form.ollamaHost" type="text" />
        </label>
        <label>
          Model
          <select v-model="form.ollamaModel">
            <option
              v-for="model in modelsFor('OLLAMA', form.ollamaModel)"
              :key="model"
              :value="model"
            >
              {{ model }}
            </option>
          </select>
        </label>
        <button
          class="settings-button ghost"
          type="button"
          :disabled="probing !== undefined"
          @click="test('OLLAMA')"
        >
          {{ probing === "OLLAMA" ? "Testing…" : "Probe" }}
        </button>
        <p
          v-if="probeResult.provider === 'OLLAMA' && probeResult.durationMs > 0"
          class="probe-result"
          :class="probeResult.available ? 'ready' : 'error'"
        >
          {{
            probeResult.available
              ? `Ready · ${probeResult.models?.join(", ") ?? ""}`
              : (probeResult.reason ?? "Unavailable")
          }}
        </p>
      </fieldset>
      <fieldset>
        <legend>Codex CLI</legend>
        <label>
          Executable
          <input v-model="form.codexExecutable" type="text" />
        </label>
        <label>
          Model
          <select v-model="form.codexModel">
            <option value="">Use Codex CLI default</option>
            <option
              v-for="model in modelsFor('CODEX', form.codexModel)"
              :key="model"
              :value="model"
            >
              {{ model }}
            </option>
          </select>
        </label>
        <label>
          Timeout (s)
          <input
            v-model.number="form.codexTimeoutSeconds"
            type="number"
            min="60"
            max="1800"
          />
        </label>
        <button
          class="settings-button ghost"
          type="button"
          :disabled="probing !== undefined"
          @click="test('CODEX', form.codexExecutable)"
        >
          {{ probing === "CODEX" ? "Testing…" : "Probe" }}
        </button>
        <p
          v-if="probeResult.provider === 'CODEX' && probeResult.durationMs > 0"
          class="probe-result"
          :class="probeResult.available ? 'ready' : 'error'"
        >
          {{
            probeResult.available
              ? `Ready · ${probeResult.version ?? ""}`
              : (probeResult.reason ?? "Unavailable")
          }}
        </p>
      </fieldset>
      <fieldset>
        <legend>Qwen CLI</legend>
        <label>
          Executable
          <input v-model="form.qwenExecutable" type="text" />
        </label>
        <label>
          Model
          <select v-model="form.qwenModel">
            <option value="">Use Qwen CLI default</option>
            <option
              v-for="model in modelsFor('QWEN', form.qwenModel)"
              :key="model"
              :value="model"
            >
              {{ model }}
            </option>
          </select>
        </label>
        <label>
          Timeout (s)
          <input
            v-model.number="form.qwenTimeoutSeconds"
            type="number"
            min="60"
            max="1800"
          />
        </label>
        <button
          class="settings-button ghost"
          type="button"
          :disabled="probing !== undefined"
          @click="test('QWEN', form.qwenExecutable)"
        >
          {{ probing === "QWEN" ? "Testing…" : "Probe" }}
        </button>
        <p
          v-if="probeResult.provider === 'QWEN' && probeResult.durationMs > 0"
          class="probe-result"
          :class="probeResult.available ? 'ready' : 'error'"
        >
          {{
            probeResult.available
              ? `Ready · ${probeResult.version ?? ""}`
              : (probeResult.reason ?? "Unavailable")
          }}
        </p>
      </fieldset>
      <fieldset>
        <legend>OpenClaude CLI</legend>
        <label>
          Executable
          <input v-model="form.claudeExecutable" type="text" />
        </label>
        <label>
          Model
          <select v-model="form.claudeModel">
            <option value="">Use OpenClaude default</option>
            <option
              v-for="model in modelOptionsFor('CLAUDE', form.claudeModel)"
              :key="model.value"
              :value="model.value"
            >
              {{ model.label }}
            </option>
          </select>
        </label>
        <label>
          Timeout (s)
          <input
            v-model.number="form.claudeTimeoutSeconds"
            type="number"
            min="60"
            max="1800"
          />
        </label>
        <button
          class="settings-button ghost"
          type="button"
          :disabled="probing !== undefined"
          @click="test('CLAUDE', form.claudeExecutable)"
        >
          {{ probing === "CLAUDE" ? "Testing…" : "Probe" }}
        </button>
        <p
          v-if="probeResult.provider === 'CLAUDE' && probeResult.durationMs > 0"
          class="probe-result"
          :class="probeResult.available ? 'ready' : 'error'"
        >
          {{
            probeResult.available
              ? `CLI found · ${probeResult.version ?? ""}`
              : (probeResult.reason ?? "Unavailable")
          }}
        </p>
      </fieldset>
      <fieldset class="assistant-role">
        <legend>ClaudeBrain</legend>
        <label>
          Framework path
          <input v-model="form.claudeBrainPath" type="text" />
        </label>
        <p class="dim">
          Playbooks are discovered from this local folder and loaded only when
          Auto Router or a selected Brain playbook is active.
        </p>
      </fieldset>
      <fieldset class="assistant-role">
        <legend>Assistant identity</legend>
        <label>
          Persistent role and analysis instructions
          <textarea v-model="form.assistantInstructions" rows="12" />
        </label>
        <p class="dim">
          The shipped default is also documented in AI_COMPANION.md.
        </p>
      </fieldset>
      <fieldset>
        <legend>Redaction</legend>
        <label
          ><input v-model="form.redactHeaders" type="checkbox" /> Redact
          authorization/cookie/api-key headers</label
        >
        <label
          ><input v-model="form.redactCookies" type="checkbox" /> Always redact
          Set-Cookie</label
        >
        <label
          ><input v-model="form.redactQuery" type="checkbox" /> Redact sensitive
          query params</label
        >
        <label
          ><input v-model="form.redactJson" type="checkbox" /> Walk JSON bodies
          and redact sensitive keys</label
        >
        <label
          ><input v-model="form.sanitizeOutput" type="checkbox" /> Scrub model
          output echoing secret placeholders</label
        >
        <label
          ><input v-model="form.requireCloudPreview" type="checkbox" /> Require
          a redaction preview before sending to cloud CLIs</label
        >
        <label
          ><input v-model="form.requireActionApproval" type="checkbox" />
          Require approval tokens for high-risk actions</label
        >
        <label
          ><input v-model="form.auditLogEnabled" type="checkbox" /> Append to
          the audit log</label
        >
      </fieldset>
    </form>

    <section class="settings-audit">
      <header>
        <h3>Audit log</h3>
        <select v-model="auditAction" @change="reloadAudit">
          <option value="ALL">All actions</option>
          <option value="turn.start">Turn start</option>
          <option value="action.request">Action request</option>
          <option value="action.approve">Approval</option>
          <option value="action.deny">Denial</option>
          <option value="session.create">Session create</option>
        </select>
        <input
          v-model="auditSearch"
          type="search"
          placeholder="Search…"
          @input="reloadAudit"
        />
      </header>
      <table credentials-test="ok">
        <thead>
          <tr>
            <th>When</th>
            <th>Action</th>
            <th>Session</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in auditItems" :key="entry.id">
            <td>{{ formatDate(entry.createdAt) }}</td>
            <td>
              <strong>{{ entry.action }}</strong>
            </td>
            <td>
              <code>{{ entry.sessionId.slice(0, 8) }}</code>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="auditItems.length === 0" class="dim">No audit entries yet.</p>
    </section>
  </section>
</template>

<script setup lang="ts">
import type {
  AuditEntry,
  CompanionSettings,
  ProviderCapabilities,
  ProviderHealth,
  ProviderId,
  TestProviderResult,
} from "backend/src/types";
import { onMounted, ref } from "vue";

import { useAPI } from "../sdk";

const { projectId } = defineProps<{ projectId: string }>();
const emit = defineEmits<{ saved: [] }>();

const api = useAPI();
const form = ref<CompanionSettings>(defaultForm());
const probeResult = ref<TestProviderResult>({
  provider: "OLLAMA",
  available: false,
  durationMs: 0,
  reason: "",
});
const auditItems = ref<AuditEntry[]>([]);
const auditSearch = ref<string>("");
const auditAction = ref<string>("ALL");
const capabilities = ref<ProviderCapabilities | undefined>(undefined);
const probing = ref<ProviderId | undefined>(undefined);

function defaultForm(): CompanionSettings {
  return {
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
    qwenExecutable: "/home/adminsec/.nvm/versions/node/v22.23.1/bin/qwen",
    qwenModel: "MiniMaxAI/MiniMax-M2.7",
    qwenTimeoutSeconds: 300,
    claudeExecutable:
      "/home/adminsec/.nvm/versions/node/v22.23.1/bin/openclaude",
    claudeModel: "MiniMaxAI/MiniMax-M2.7",
    claudeTimeoutSeconds: 300,
    claudeBrainPath: "/home/adminsec/Downloads/addon/123/ClaudeBrain",
    assistantInstructions: "AI Companion security-analysis assistant",
  };
}

async function load(): Promise<void> {
  const [settings, discovered] = await Promise.all([
    api.getSettings(),
    api.listCapabilities().catch(() => undefined),
  ]);
  form.value = settings;
  capabilities.value = discovered;
  const ollamaModels =
    discovered?.providers.find((entry) => entry.provider === "OLLAMA")
      ?.models ?? [];
  if (
    ollamaModels.length > 0 &&
    !ollamaModels.includes(form.value.ollamaModel)
  ) {
    form.value.ollamaModel = ollamaModels[0] ?? form.value.ollamaModel;
  }
}

async function save(): Promise<void> {
  form.value.defaultModel = selectedProviderModel(form.value.defaultProvider);
  form.value = await api.saveSettings(form.value);
  emit("saved");
}

async function test(provider: ProviderId, executable?: string): Promise<void> {
  probing.value = provider;
  try {
    probeResult.value = await api.testProvider({ provider, executable });
  } catch (error) {
    probeResult.value = {
      provider,
      available: false,
      durationMs: 1,
      reason: error instanceof Error ? error.message : String(error),
    };
    return;
  } finally {
    probing.value = undefined;
  }
  capabilities.value ??= {
    providers: [],
    defaultProvider: form.value.defaultProvider,
  };
  const providers = capabilities.value.providers;
  const existing = providers.findIndex((entry) => entry.provider === provider);
  const base: ProviderHealth =
    providers[existing] ?? providerHealthFallback(provider);
  const health: ProviderHealth = {
    ...base,
    provider,
    available: probeResult.value.available,
    executable: probeResult.value.executable,
    version: probeResult.value.version,
    models: probeResult.value.models,
    reason: probeResult.value.reason,
  };
  if (existing >= 0) providers.splice(existing, 1, health);
  else providers.push(health);
}

function modelsFor(provider: ProviderId, selected: string): string[] {
  const discovered =
    capabilities.value?.providers.find((entry) => entry.provider === provider)
      ?.models ?? [];
  return [...new Set([selected, ...discovered].filter(Boolean))];
}

function modelOptionsFor(
  provider: ProviderId,
  selected: string,
): Array<{ value: string; label: string }> {
  const health = capabilities.value?.providers.find(
    (entry) => entry.provider === provider,
  );
  const options =
    health?.modelOptions ??
    (health?.models ?? []).map((value) => ({ value, label: value }));
  return [
    ...new Map(
      [{ value: selected, label: selected }, ...options]
        .filter((entry) => entry.value)
        .map((entry) => [entry.value, entry]),
    ).values(),
  ];
}

function selectedProviderModel(provider: ProviderId): string {
  if (provider === "OLLAMA") return form.value.ollamaModel;
  if (provider === "CODEX") return form.value.codexModel;
  if (provider === "QWEN") return form.value.qwenModel;
  return form.value.claudeModel;
}

function providerHealthFallback(provider: ProviderId) {
  return {
    provider,
    available: false,
    cloudOnly: provider !== "OLLAMA",
    defaultTimeoutSeconds: 300,
    maxTimeoutSeconds: 1800,
    maxInputBytes: form.value.maxInputBytes,
    maxOutputBytes: form.value.maxOutputBytes,
  };
}

async function reloadAudit(): Promise<void> {
  const page = await api.listAudit(projectId, {
    offset: 0,
    limit: 100,
    search: auditSearch.value,
    action: auditAction.value,
  });
  auditItems.value = page.items;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString();
}

onMounted(() => {
  void load().catch(() => undefined);
  void reloadAudit().catch(() => undefined);
});
</script>

<style scoped>
.settings-root {
  padding: 12px 16px;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.settings-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.settings-form {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}
fieldset {
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 8px;
  padding: 8px 12px;
  background: var(--ai-surface, #161b22);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
legend {
  padding: 0 4px;
  color: var(--ai-muted, #afb8c1);
}
label {
  display: flex;
  flex-direction: column;
  font-size: 0.8rem;
  color: var(--ai-muted, #afb8c1);
}
input,
select,
textarea {
  background: var(--ai-surface, #0c1117);
  color: var(--ai-text, #e6edf3);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 6px;
  padding: 6px;
  margin-top: 4px;
}
.assistant-role {
  grid-column: 1 / -1;
}
.settings-button {
  background: var(--ai-surface, #161b22);
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 6px;
  padding: 6px 10px;
  color: var(--ai-text, #e6edf3);
  cursor: pointer;
  align-self: flex-start;
}
.settings-button:hover {
  background: rgba(56, 139, 253, 0.15);
}
.settings-button:disabled {
  opacity: 0.55;
  cursor: wait;
}
.probe-result {
  margin: 4px 0 0;
  font-size: 0.78rem;
}
.probe-result.ready {
  color: #3fb950;
}
.probe-result.error {
  color: #f85149;
}
.settings-button.primary {
  background: #238636;
  border-color: #2ea043;
}
.settings-button.primary:hover {
  background: #2ea043;
}
.settings-button.ghost {
  background: transparent;
}
.settings-audit {
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 8px;
  background: var(--ai-surface, #161b22);
  padding: 10px;
}
.settings-audit header {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.settings-audit header h3 {
  margin: 0;
  font-size: 0.95rem;
}
.settings-audit table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.78rem;
  margin-top: 8px;
}
.settings-audit th,
.settings-audit td {
  text-align: left;
  padding: 4px 6px;
  border-bottom: 1px solid var(--ai-border, #30363d);
}
.dim {
  color: var(--ai-muted, #8b949e);
}
</style>
