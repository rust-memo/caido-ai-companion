<template>
  <article class="ai-companion-root">
    <header class="ai-companion-header">
      <h1 class="ai-companion-title">
        <span class="ai-companion-orb" />
        AI Companion
      </h1>
      <span class="header-separator" />
      <nav class="ai-companion-tabs">
        <button
          v-for="view in views"
          :key="view.id"
          class="ai-companion-tab"
          :class="{ active: view.id === active }"
          @click="active = view.id"
        >
          {{ view.label }}
        </button>
      </nav>
    </header>

    <ChatView
      v-show="active === 'chat'"
      class="ai-companion-content"
      :project-id="projectId"
      :session-id="currentSessionId"
      :queued-context="queuedContext"
      :settings-revision="settingsRevision"
      :brain-skill-id="selectedBrainSkillId"
      @launch="switchToChat"
      @brain-change="selectedBrainSkillId = $event"
    />
    <SessionsView
      v-if="active === 'sessions'"
      class="ai-companion-content"
      :project-id="projectId"
      :active-session-id="currentSessionId"
      @launch="switchToChat"
    />
    <BrainView
      v-if="active === 'brain'"
      class="ai-companion-content"
      :active-skill-id="selectedBrainSkillId"
      @activate="activateBrain"
    />
    <SettingsView
      v-if="active === 'settings'"
      class="ai-companion-content"
      :project-id="projectId"
      @saved="settingsRevision += 1"
    />

    <footer class="ai-companion-footer">
      <div class="footer-status" :class="{ active: turnStatus.active }">
        <span class="status-spinner" />
        <strong>{{
          turnStatus.active ? phaseLabel(turnStatus.phase) : "Ready"
        }}</strong>
        <progress :value="turnStatus.progress" max="100" />
        <span v-if="turnStatus.active">{{ turnStatus.progress }}%</span>
      </div>
      <span class="footer-hint"
        >AI Companion · Security analysis workspace</span
      >
      <div class="footer-meta">
        <span>{{ sessionLabel }}</span>
        <span class="connected"><i /> Plugin connected</span>
      </div>
    </footer>
  </article>
</template>

<script setup lang="ts">
import type {
  QueuedCaidoContext,
  TurnPhase,
  TurnStatus,
} from "backend/src/types";
import { computed, onMounted, onUnmounted, ref } from "vue";

import { useAPI, useSDK } from "./sdk";
import BrainView from "./views/BrainView.vue";
import ChatView from "./views/ChatView.vue";
import SessionsView from "./views/SessionsView.vue";
import SettingsView from "./views/SettingsView.vue";

const sdk = useSDK();
const api = useAPI();

type ViewId = "chat" | "sessions" | "brain" | "settings";
const views: { id: ViewId; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "sessions", label: "Sessions" },
  { id: "brain", label: "Brain" },
  { id: "settings", label: "Settings" },
];

const active = ref<ViewId>("chat");
const projectId = ref<string>("");
const currentSessionId = ref<string | undefined>(undefined);
const queuedContext = ref<QueuedCaidoContext | undefined>(undefined);
const settingsRevision = ref<number>(0);
const selectedBrainSkillId = ref<string>("AUTO");

const turnStatus = ref<{
  active: boolean;
  phase: TurnPhase;
  progress: number;
  message: string;
}>({ active: false, phase: "IDLE", progress: 0, message: "" });

const sessionLabel = computed(() => {
  if (currentSessionId.value === undefined) return "No session selected";
  return `Session: ${currentSessionId.value.slice(0, 8)}`;
});

let projectListener: { stop: () => void } | undefined;
let statusListener: { stop: () => void } | undefined;
let deltaListener: { stop: () => void } | undefined;
let contextListener: { stop: () => void } | undefined;

function switchToChat(payload: { sessionId?: string }): void {
  if (payload.sessionId !== undefined) {
    currentSessionId.value = payload.sessionId;
  }
  active.value = "chat";
}

function activateBrain(skillId: string): void {
  selectedBrainSkillId.value = skillId;
  active.value = "chat";
}

function trackPhase(status: TurnStatus) {
  switch (status.phase) {
    case "PREPARING":
    case "REDACTING":
    case "GENERATING":
    case "POST_PROCESSING":
      return {
        active: true,
        phase: status.phase,
        progress: phaseProgress(status.phase),
        message: status.message,
      };
    case "COMPLETE":
    case "ERROR":
    case "CANCELLED":
      return {
        active: false,
        phase: status.phase,
        progress: 100,
        message: status.message,
      };
    default:
      return { active: false, phase: status.phase, progress: 0, message: "" };
  }
}

function phaseProgress(phase: TurnPhase): number {
  switch (phase) {
    case "PREPARING":
      return 15;
    case "REDACTING":
      return 35;
    case "GENERATING":
      return 65;
    case "POST_PROCESSING":
      return 85;
    default:
      return 0;
  }
}

function phaseLabel(phase: TurnPhase): string {
  switch (phase) {
    case "PREPARING":
      return "Preparing…";
    case "REDACTING":
      return "Redacting…";
    case "GENERATING":
      return "Generating…";
    case "POST_PROCESSING":
      return "Post-processing…";
    case "COMPLETE":
      return "Complete";
    case "CANCELLED":
      return "Cancelled";
    case "ERROR":
      return "Error";
    default:
      return "Idle";
  }
}

onMounted(async () => {
  projectId.value = (await api.getCurrentProjectId()) ?? "";
  projectListener = sdk.projects.onCurrentProjectChange((event) => {
    void api.cancelAllTurns().catch(() => undefined);
    projectId.value = event.projectId?.toString() ?? "";
    currentSessionId.value = undefined;
  });
  statusListener = sdk.backend.onEvent("turn.status", (status) => {
    turnStatus.value = trackPhase(status);
  });
  deltaListener = sdk.backend.onEvent("turn.delta", (delta) => {
    if (currentSessionId.value === delta.sessionId) {
      turnStatus.value.progress = Math.min(95, turnStatus.value.progress + 1);
    }
  });
  contextListener = sdk.backend.onEvent("context.queued", (context) => {
    queuedContext.value = context;
    active.value = "chat";
  });
});

onUnmounted(() => {
  projectListener?.stop();
  statusListener?.stop();
  deltaListener?.stop();
  contextListener?.stop();
});
</script>

<style scoped>
.ai-companion-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #080d13;
  color: var(--ai-text, #e6edf3);
}
.ai-companion-header {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 13px;
  min-height: 50px;
  padding: 0 18px;
  border-bottom: 1px solid var(--ai-border, #30363d);
  background: linear-gradient(180deg, #090e14, #080c12);
}
.ai-companion-title {
  font-size: 0.98rem;
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  font-weight: 600;
}
.ai-companion-orb {
  width: 23px;
  height: 23px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 65% 25%, #f4a7ff 0 5%, transparent 24%),
    radial-gradient(circle at 28% 72%, #00b8ff, transparent 45%),
    linear-gradient(135deg, #7b3ff2, #176bff 58%, #2de2e6);
  box-shadow:
    0 0 0 1px rgba(130, 111, 255, 0.55),
    0 0 18px rgba(52, 126, 255, 0.62);
}
.header-separator {
  width: 1px;
  height: 24px;
  background: var(--ai-border, #30363d);
}
.ai-companion-tabs {
  display: flex;
  align-self: stretch;
  gap: 3px;
}
.ai-companion-tab {
  position: relative;
  border: 0;
  background: transparent;
  color: var(--ai-muted, #8b949e);
  padding: 0 13px;
  border-radius: 0;
  cursor: pointer;
  font-size: 0.78rem;
  transition:
    background 120ms ease,
    color 120ms ease;
}
.ai-companion-tab:hover {
  background: rgba(56, 139, 253, 0.12);
  color: var(--ai-text, #e6edf3);
}
.ai-companion-tab.active {
  background: transparent;
  color: #79c0ff;
}
.ai-companion-tab.active::after {
  position: absolute;
  right: 8px;
  bottom: 0;
  left: 8px;
  height: 3px;
  border-radius: 3px 3px 0 0;
  background: #2f81f7;
  content: "";
}
.ai-companion-content {
  flex: 1;
  overflow: hidden;
}
.ai-companion-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 48px;
  padding: 0 22px;
  border-top: 1px solid var(--ai-border, #30363d);
  font-size: 0.75rem;
  color: var(--ai-muted, #8b949e);
}
.footer-status,
.footer-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}
.status-spinner {
  width: 11px;
  height: 11px;
  border: 2px solid #2f81f7;
  border-radius: 50%;
}
.footer-status.active .status-spinner {
  border-top-color: transparent;
  animation: status-spin 0.8s linear infinite;
}
.footer-status progress {
  width: 150px;
  height: 6px;
  accent-color: #2f81f7;
}
.footer-hint {
  color: #7d8590;
}
.footer-meta {
  margin-left: auto;
}
.connected {
  display: flex;
  align-items: center;
  gap: 6px;
}
.connected i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #3fb950;
  box-shadow: 0 0 7px rgba(63, 185, 80, 0.65);
}
@keyframes status-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 760px) {
  .ai-companion-header {
    padding: 0 12px;
  }
  .header-separator,
  .footer-hint {
    display: none;
  }
  .ai-companion-tab {
    padding: 0 10px;
  }
  .footer-status progress,
  .connected {
    display: none;
  }
}
.dim {
  color: var(--ai-muted, #8b949e);
}
</style>
