<template>
  <section class="brain-root">
    <header class="brain-hero">
      <div>
        <span class="brain-eyebrow">CLAUDEBRAIN PLAYBOOK LIBRARY</span>
        <h2>Security methodology, routed into every AI provider</h2>
        <p>
          Auto Router selects the closest playbook from the request. You can
          also lock one playbook for focused testing; no ClaudeBrain hook or
          command runs automatically.
        </p>
      </div>
      <div class="brain-health" :class="{ ready: catalog?.available }">
        <span />
        <strong>{{ catalog?.available ? "Connected" : "Unavailable" }}</strong>
        <small>{{ catalog?.skills.length ?? 0 }} playbooks</small>
      </div>
    </header>

    <div class="brain-workspace">
      <aside class="brain-library">
        <div class="brain-library-tools">
          <input
            v-model="search"
            type="search"
            placeholder="Search playbooks…"
          />
          <code :title="catalog?.root">{{ compactPath(catalog?.root) }}</code>
        </div>

        <button
          class="brain-card auto-card"
          :class="{ active: activeSkillId === 'AUTO' }"
          type="button"
          @click="selectAuto"
        >
          <span class="brain-card-icon">⌁</span>
          <span>
            <strong>Auto Router</strong>
            <small
              >Detects the attack surface and loads one relevant
              playbook.</small
            >
          </span>
          <i>{{ activeSkillId === "AUTO" ? "ACTIVE" : "USE" }}</i>
        </button>

        <p v-if="loading" class="brain-state">Discovering ClaudeBrain…</p>
        <p v-else-if="catalog?.reason" class="brain-state error">
          {{ catalog.reason }}
        </p>
        <div v-else class="brain-card-list">
          <button
            v-for="skill in filteredSkills"
            :key="skill.id"
            class="brain-card"
            :class="{
              active: activeSkillId === skill.id,
              selected: selectedId === skill.id,
            }"
            type="button"
            @click="inspect(skill.id)"
          >
            <span class="brain-card-icon">{{ iconFor(skill.id) }}</span>
            <span>
              <strong>{{ skill.name }}</strong>
              <small>{{ skill.description }}</small>
              <em>{{ skill.category }}</em>
            </span>
            <i>{{ activeSkillId === skill.id ? "ACTIVE" : "VIEW" }}</i>
          </button>
        </div>
      </aside>

      <main class="brain-detail">
        <template v-if="detail">
          <header class="brain-detail-header">
            <div>
              <span class="brain-eyebrow">{{ detail.category }}</span>
              <h3>{{ detail.name }}</h3>
              <p>{{ detail.description }}</p>
            </div>
            <button
              class="activate-button"
              type="button"
              @click="activate(detail.id)"
            >
              {{
                activeSkillId === detail.id
                  ? "✓ Active in Chat"
                  : "Activate in Chat →"
              }}
            </button>
          </header>
          <div class="brain-safety-strip">
            <strong>Caido-safe adaptation</strong>
            <span>
              Methodology is added to the model context. Shell, hooks, wiki
              writes, and automatic requests remain disabled.
            </span>
          </div>
          <SafeMarkdown class="brain-markdown" :content="detail.instructions" />
        </template>
        <div v-else class="brain-empty-detail">
          <span>⌁</span>
          <h3>Choose a playbook</h3>
          <p>
            Inspect its methodology, then activate it for the Chat workspace.
          </p>
        </div>
      </main>
    </div>
  </section>
</template>

<script setup lang="ts">
import type {
  BrainCatalog,
  BrainSkillDetail,
  BrainSkillSummary,
} from "backend/src/types";
import { computed, onMounted, ref } from "vue";

import SafeMarkdown from "../components/SafeMarkdown.vue";
import { useAPI } from "../sdk";

const { activeSkillId } = defineProps<{ activeSkillId: string }>();
const emit = defineEmits<{ activate: [skillId: string] }>();

const api = useAPI();
const catalog = ref<BrainCatalog | undefined>(undefined);
const detail = ref<BrainSkillDetail | undefined>(undefined);
const selectedId = ref<string>("");
const search = ref<string>("");
const loading = ref<boolean>(true);

const filteredSkills = computed<BrainSkillSummary[]>(() => {
  const needle = search.value.trim().toLowerCase();
  if (needle === "") return catalog.value?.skills ?? [];
  return (catalog.value?.skills ?? []).filter((skill) =>
    `${skill.name} ${skill.id} ${skill.description} ${skill.category}`
      .toLowerCase()
      .includes(needle),
  );
});

async function inspect(id: string): Promise<void> {
  selectedId.value = id;
  detail.value = await api.getBrainSkill(id);
}

function activate(id: string): void {
  emit("activate", id);
}

function selectAuto(): void {
  detail.value = undefined;
  selectedId.value = "";
  emit("activate", "AUTO");
}

function compactPath(path: string | undefined): string {
  if (path === undefined || path.length === 0) return "Path not configured";
  return path.length > 58 ? `…${path.slice(-57)}` : path;
}

function iconFor(id: string): string {
  if (id.includes("auth") || id.includes("idor")) return "⌾";
  if (id.includes("sqli") || id.includes("injection")) return "⌁";
  if (id.includes("xss") || id.includes("upload")) return "◇";
  if (id.includes("evidence") || id.includes("triage")) return "✓";
  if (id.includes("next") || id.includes("coverage")) return "➤";
  return "▤";
}

onMounted(async () => {
  try {
    catalog.value = await api.listBrainCatalog();
    const initial =
      activeSkillId !== "AUTO" && activeSkillId !== "NONE"
        ? activeSkillId
        : catalog.value.skills[0]?.id;
    if (initial !== undefined) await inspect(initial);
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.brain-root {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  background: #080d13;
}
.brain-hero {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 18px 22px;
  border-bottom: 1px solid #293545;
  background:
    radial-gradient(circle at 18% 0, rgba(85, 68, 255, 0.18), transparent 38%),
    linear-gradient(135deg, #0d1420, #090f17);
}
.brain-hero h2,
.brain-detail h3 {
  margin: 4px 0 6px;
  color: #edf4fc;
}
.brain-hero h2 {
  font-size: 1.08rem;
}
.brain-hero p,
.brain-detail-header p {
  max-width: 760px;
  margin: 0;
  color: #9cacbe;
  font-size: 0.76rem;
  line-height: 1.5;
}
.brain-eyebrow {
  color: #8cbcff;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.13em;
  text-transform: uppercase;
}
.brain-health {
  display: grid;
  grid-template-columns: auto auto;
  align-items: center;
  gap: 2px 7px;
  min-width: 130px;
  padding: 9px 12px;
  border: 1px solid #334052;
  border-radius: 8px;
  background: rgba(8, 13, 19, 0.65);
}
.brain-health > span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f85149;
}
.brain-health.ready > span {
  background: #3fb950;
  box-shadow: 0 0 10px rgba(63, 185, 80, 0.72);
}
.brain-health strong {
  font-size: 0.73rem;
}
.brain-health small {
  grid-column: 2;
  color: #8493a4;
  font-size: 0.64rem;
}
.brain-workspace {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: minmax(310px, 35%) minmax(0, 1fr);
}
.brain-library {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: 9px;
  padding: 13px;
  overflow: hidden;
  border-right: 1px solid #293545;
  background: #0a1017;
}
.brain-library-tools {
  display: grid;
  gap: 6px;
}
.brain-library-tools input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #344153;
  border-radius: 7px;
  background: #101823;
  color: #e7edf5;
  padding: 8px 10px;
}
.brain-library-tools code {
  overflow: hidden;
  color: #728297;
  font-size: 0.62rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.brain-card-list {
  display: grid;
  min-height: 0;
  gap: 7px;
  overflow-y: auto;
  padding-right: 5px;
  overscroll-behavior: contain;
}
.brain-card {
  display: grid;
  width: 100%;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 9px;
  border: 1px solid #293545;
  border-radius: 8px;
  background: linear-gradient(135deg, #111923, #0d141d);
  color: #dfe9f5;
  padding: 10px;
  text-align: left;
  cursor: pointer;
}
.brain-card:hover,
.brain-card.selected {
  border-color: #416994;
  background: linear-gradient(135deg, #142238, #0e1722);
}
.brain-card.active {
  border-color: #2f81f7;
  box-shadow: inset 3px 0 #2f81f7;
}
.auto-card {
  flex: 0 0 auto;
  border-color: rgba(139, 92, 246, 0.55);
  background: linear-gradient(135deg, rgba(91, 60, 190, 0.2), #0e1621);
}
.brain-card-icon {
  display: grid;
  width: 27px;
  height: 27px;
  place-items: center;
  border: 1px solid #446283;
  border-radius: 7px;
  color: #8cbcff;
}
.brain-card > span:nth-child(2) {
  display: grid;
  min-width: 0;
  gap: 3px;
}
.brain-card strong {
  font-size: 0.76rem;
}
.brain-card small {
  display: -webkit-box;
  overflow: hidden;
  color: #8998a9;
  font-size: 0.65rem;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.brain-card em {
  color: #6483a7;
  font-size: 0.59rem;
  font-style: normal;
  text-transform: uppercase;
}
.brain-card i {
  color: #6e8eb3;
  font-size: 0.56rem;
  font-style: normal;
  font-weight: 800;
}
.brain-state {
  color: #8f9dae;
  font-size: 0.72rem;
}
.brain-state.error {
  color: #f07870;
}
.brain-detail {
  min-height: 0;
  overflow-y: auto;
  padding: 18px 22px 28px;
  overscroll-behavior: contain;
  background:
    radial-gradient(circle at 90% 0, rgba(47, 129, 247, 0.08), transparent 35%),
    #0b1118;
}
.brain-detail-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  padding-bottom: 14px;
  border-bottom: 1px solid #293545;
}
.activate-button {
  flex: 0 0 auto;
  border: 1px solid #2f81f7;
  border-radius: 7px;
  background: #12325d;
  color: #eaf3ff;
  padding: 8px 12px;
  cursor: pointer;
}
.activate-button:hover {
  background: #17457f;
}
.brain-safety-strip {
  display: flex;
  gap: 9px;
  margin: 14px 0;
  border: 1px solid rgba(63, 185, 80, 0.32);
  border-radius: 7px;
  background: rgba(63, 185, 80, 0.06);
  color: #9fb1c2;
  padding: 9px 11px;
  font-size: 0.7rem;
}
.brain-safety-strip strong {
  color: #7ee787;
}
.brain-markdown {
  color: #c8d3df;
  font-size: 0.78rem;
  line-height: 1.55;
  user-select: text;
}
.brain-empty-detail {
  display: grid;
  min-height: 100%;
  place-content: center;
  text-align: center;
  color: #7f8d9e;
}
.brain-empty-detail > span {
  color: #609cea;
  font-size: 2rem;
}
.brain-empty-detail h3 {
  margin: 8px 0 4px;
}
.brain-empty-detail p {
  margin: 0;
  font-size: 0.75rem;
}
@media (max-width: 850px) {
  .brain-hero {
    align-items: flex-start;
    padding: 13px;
  }
  .brain-workspace {
    display: block;
    overflow-y: auto;
  }
  .brain-library {
    max-height: 52vh;
    border-right: 0;
    border-bottom: 1px solid #293545;
  }
  .brain-detail {
    overflow: visible;
  }
}
</style>
