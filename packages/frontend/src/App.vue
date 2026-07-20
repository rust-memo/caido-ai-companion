<template>
  <article class="ai-companion-root">
    <header class="ai-companion-header">
      <h1 class="ai-companion-title">
        <span class="ai-companion-dot" />
        AI Companion
      </h1>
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
      @launch="switchToChat"
    />
    <SessionsView
      v-if="active === 'sessions'"
      class="ai-companion-content"
      :project-id="projectId"
      :active-session-id="currentSessionId"
      @launch="switchToChat"
    />
    <SettingsView
      v-if="active === 'settings'"
      class="ai-companion-content"
      :project-id="projectId"
      @saved="settingsRevision += 1"
    />

    <footer class="ai-companion-footer">
      <span v-if="turnStatus.active" class="tag">
        {{ phaseLabel(turnStatus.phase) }}
        <progress :value="turnStatus.progress" max="100" />
      </span>
      <span class="dim">{{ sessionLabel }}</span>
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
import ChatView from "./views/ChatView.vue";
import SessionsView from "./views/SessionsView.vue";
import SettingsView from "./views/SettingsView.vue";

const sdk = useSDK();
const api = useAPI();

type ViewId = "chat" | "sessions" | "settings";
const views: { id: ViewId; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "sessions", label: "Sessions" },
  { id: "settings", label: "Settings" },
];

const active = ref<ViewId>("chat");
const projectId = ref<string>("");
const currentSessionId = ref<string | undefined>(undefined);
const queuedContext = ref<QueuedCaidoContext | undefined>(undefined);
const settingsRevision = ref<number>(0);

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
  background: var(--ai-bg, #0d1117);
  color: var(--ai-text, #e6edf3);
}
.ai-companion-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--ai-border, #30363d);
}
.ai-companion-title {
  font-size: 1rem;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-weight: 600;
}
.ai-companion-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: linear-gradient(135deg, #58a6ff, #d2a8ff);
}
.ai-companion-tabs {
  display: flex;
  gap: 4px;
}
.ai-companion-tab {
  border: 0;
  background: transparent;
  color: var(--ai-muted, #8b949e);
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
  transition:
    background 120ms ease,
    color 120ms ease;
}
.ai-companion-tab:hover {
  background: rgba(56, 139, 253, 0.12);
  color: var(--ai-text, #e6edf3);
}
.ai-companion-tab.active {
  background: rgba(56, 139, 253, 0.2);
  color: var(--ai-text, #e6edf3);
}
.ai-companion-content {
  flex: 1;
  overflow: hidden;
}
.ai-companion-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 16px;
  border-top: 1px solid var(--ai-border, #30363d);
  font-size: 0.75rem;
  color: var(--ai-muted, #8b949e);
}
.tag progress {
  margin-left: 6px;
  width: 90px;
}
.dim {
  color: var(--ai-muted, #8b949e);
}
</style>
