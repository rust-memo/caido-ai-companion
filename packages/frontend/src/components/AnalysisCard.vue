<template>
  <section class="analysis-card" :class="[`card-${size}`, `tone-${tone}`]">
    <header class="analysis-card-header">
      <div>
        <span class="analysis-card-icon">{{ icon }}</span>
        <h4>{{ title }}</h4>
      </div>
      <span v-if="items.length > 1" class="analysis-card-count">
        {{ items.length }}
      </span>
    </header>

    <component :is="ordered ? 'ol' : 'ul'" class="analysis-card-list">
      <li v-for="(item, index) in visibleItems" :key="itemKey(item, index)">
        <button
          v-if="actionLabel !== undefined"
          class="analysis-card-item actionable"
          type="button"
          @click="$emit('select', item)"
        >
          <div class="analysis-item-content" dir="auto">
            <strong v-if="item.title" class="analysis-item-title">{{
              item.title
            }}</strong>
            <span class="analysis-item-detail">{{ item.detail }}</span>
            <span
              v-if="item.source || item.evidenceType || item.severity"
              class="analysis-item-meta"
            >
              <em v-if="item.evidenceType" :class="`type-${item.evidenceType}`">
                {{ item.evidenceType.replace("_", " ") }}
              </em>
              <em v-if="item.severity" :class="`severity-${item.severity}`">
                {{ item.severity }}
              </em>
              <small v-if="item.source">{{ item.source }}</small>
            </span>
          </div>
          <span class="analysis-card-action">{{ actionLabel }} →</span>
        </button>
        <div v-else class="analysis-card-item">
          <div class="analysis-item-content" dir="auto">
            <strong v-if="item.title" class="analysis-item-title">{{
              item.title
            }}</strong>
            <span class="analysis-item-detail">{{ item.detail }}</span>
            <span
              v-if="item.source || item.evidenceType || item.severity"
              class="analysis-item-meta"
            >
              <em v-if="item.evidenceType" :class="`type-${item.evidenceType}`">
                {{ item.evidenceType.replace("_", " ") }}
              </em>
              <em v-if="item.severity" :class="`severity-${item.severity}`">
                {{ item.severity }}
              </em>
              <small v-if="item.source">{{ item.source }}</small>
            </span>
          </div>
        </div>
      </li>
    </component>

    <button
      v-if="items.length > limit"
      class="analysis-card-more"
      type="button"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? "Show less" : `Show ${items.length - limit} more` }}
    </button>
  </section>
</template>

<script setup lang="ts">
import type { AnalysisItem } from "backend/src/types";
import { computed, ref } from "vue";

const {
  title,
  icon,
  items,
  size = "small",
  tone = "neutral",
  ordered = false,
  limit = 4,
  actionLabel = undefined,
} = defineProps<{
  title: string;
  icon: string;
  items: AnalysisItem[];
  size?: "small" | "medium" | "large";
  tone?: "neutral" | "positive" | "negative" | "warning" | "info";
  ordered?: boolean;
  limit?: number;
  actionLabel?: string;
}>();

defineEmits<{ select: [item: AnalysisItem] }>();

const expanded = ref<boolean>(false);
const visibleItems = computed(() =>
  expanded.value ? items : items.slice(0, limit),
);

function itemKey(item: AnalysisItem, index: number): string {
  return `${index}:${item.title ?? ""}:${item.detail}`;
}
</script>

<style scoped>
.analysis-card {
  min-width: 0;
  grid-column: span 12;
  overflow: hidden;
  border: 1px solid #2b3745;
  border-top: 3px solid #53657a;
  border-radius: 9px;
  background: linear-gradient(145deg, #101821, #0b1219);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14);
}
.analysis-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(74, 91, 111, 0.4);
}
.analysis-card-header > div {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.analysis-card-header h4 {
  margin: 0;
  color: #e6edf5;
  font-size: 0.75rem;
}
.analysis-card-icon {
  display: grid;
  flex: 0 0 22px;
  width: 22px;
  height: 22px;
  place-items: center;
  border: 1px solid #60758e;
  border-radius: 50%;
  color: #a8bad0;
  font-size: 0.62rem;
}
.analysis-card-count {
  border-radius: 999px;
  background: rgba(107, 126, 148, 0.16);
  color: #8798aa;
  padding: 2px 6px;
  font-size: 0.6rem;
}
.analysis-card-list {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.analysis-card-list > li {
  margin: 0;
  border-bottom: 1px solid rgba(49, 62, 76, 0.5);
}
.analysis-card-list > li:last-child {
  border-bottom: 0;
}
.analysis-card-item {
  display: block;
  width: 100%;
  box-sizing: border-box;
  border: 0;
  background: transparent;
  color: #c3ceda;
  padding: 10px 12px;
  text-align: inherit;
}
.analysis-card-item.actionable {
  cursor: pointer;
}
.analysis-card-item.actionable:hover {
  background: rgba(47, 129, 247, 0.08);
}
:deep(.analysis-item-content) {
  display: grid;
  gap: 4px;
  line-height: 1.42;
}
:deep(.analysis-item-title) {
  color: #edf3fa;
  font-size: 0.72rem;
}
:deep(.analysis-item-detail) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
:deep(.analysis-item-meta) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
:deep(.analysis-item-meta em),
:deep(.analysis-item-meta small) {
  border-radius: 999px;
  background: rgba(89, 107, 128, 0.16);
  color: #8292a4;
  padding: 2px 6px;
  font-size: 0.58rem;
  font-style: normal;
}
:deep(.analysis-item-meta .type-direct) {
  color: #7ee787;
}
:deep(.analysis-item-meta .type-inferred) {
  color: #d2a8ff;
}
:deep(.analysis-item-meta .severity-high),
:deep(.analysis-item-meta .severity-critical) {
  color: #ff7b72;
}
.analysis-card-action {
  display: block;
  margin-top: 5px;
  color: #58a6ff;
  font-size: 0.62rem;
}
.analysis-card-more {
  width: 100%;
  border: 0;
  border-top: 1px solid #293544;
  background: rgba(47, 129, 247, 0.06);
  color: #79c0ff;
  padding: 7px 10px;
  font-size: 0.66rem;
  cursor: pointer;
}
.tone-positive {
  border-top-color: #3fb950;
}
.tone-negative {
  border-top-color: #f05b46;
}
.tone-warning {
  border-top-color: #d29922;
}
.tone-info {
  border-top-color: #2f81f7;
}
@container analysis-grid (min-width: 560px) {
  .card-small,
  .card-medium {
    grid-column: span 6;
  }
}
@container analysis-grid (min-width: 900px) {
  .card-small {
    grid-column: span 4;
  }
}
</style>
