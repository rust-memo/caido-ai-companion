<template>
  <div class="safe-markdown" dir="auto">
    <template v-for="(block, index) in blocks" :key="index">
      <component :is="`h${block.level}`" v-if="block.type === 'heading'">
        {{ block.text }}
      </component>
      <p v-else-if="block.type === 'paragraph'">{{ block.text }}</p>
      <blockquote v-else-if="block.type === 'quote'">
        {{ block.text }}
      </blockquote>
      <ul v-else-if="block.type === 'unordered-list'">
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
          {{ item }}
        </li>
      </ul>
      <ol v-else-if="block.type === 'ordered-list'">
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
          {{ item }}
        </li>
      </ol>
      <pre v-else-if="block.type === 'code'"><code>{{ block.text }}</code></pre>
      <hr v-else />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph" | "quote" | "code"; text: string }
  | { type: "unordered-list" | "ordered-list"; items: string[] }
  | { type: "rule" };

const { content } = defineProps<{ content: string }>();
const blocks = computed(() => parseMarkdown(content));

function parseMarkdown(content: string): Block[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const result: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim().length === 0) {
      index += 1;
      continue;
    }
    if (/^```/.test(line.trim())) {
      const code: string[] = [];
      index += 1;
      while (
        index < lines.length &&
        !/^```/.test((lines[index] ?? "").trim())
      ) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) index += 1;
      result.push({ type: "code", text: code.join("\n") });
      continue;
    }
    const heading = /^(#{1,4})\s+(.+)$/.exec(line.trim());
    if (heading !== null) {
      result.push({
        type: "heading",
        level: Math.min(4, heading[1]?.length ?? 2),
        text: heading[2] ?? "",
      });
      index += 1;
      continue;
    }
    if (/^\s*[-*_]{3,}\s*$/.test(line)) {
      result.push({ type: "rule" });
      index += 1;
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index] ?? "")) {
        items.push((lines[index] ?? "").replace(/^\s*[-*+]\s+/, ""));
        index += 1;
      }
      result.push({ type: "unordered-list", items });
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (
        index < lines.length &&
        /^\s*\d+[.)]\s+/.test(lines[index] ?? "")
      ) {
        items.push((lines[index] ?? "").replace(/^\s*\d+[.)]\s+/, ""));
        index += 1;
      }
      result.push({ type: "ordered-list", items });
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index] ?? "")) {
        quote.push((lines[index] ?? "").replace(/^\s*>\s?/, ""));
        index += 1;
      }
      result.push({ type: "quote", text: quote.join("\n") });
      continue;
    }

    const paragraph: string[] = [line.trim()];
    index += 1;
    while (
      index < lines.length &&
      (lines[index] ?? "").trim().length > 0 &&
      !/^(#{1,4})\s+/.test((lines[index] ?? "").trim()) &&
      !/^```/.test((lines[index] ?? "").trim()) &&
      !/^\s*[-*+]\s+/.test(lines[index] ?? "") &&
      !/^\s*\d+[.)]\s+/.test(lines[index] ?? "") &&
      !/^\s*>\s?/.test(lines[index] ?? "")
    ) {
      paragraph.push((lines[index] ?? "").trim());
      index += 1;
    }
    result.push({ type: "paragraph", text: paragraph.join("\n") });
  }
  return result;
}
</script>

<style scoped>
.safe-markdown {
  user-select: text;
  cursor: text;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.safe-markdown :is(h1, h2, h3, h4) {
  color: var(--ai-text, #e6edf3);
  margin: 1.15em 0 0.45em;
  line-height: 1.3;
}
.safe-markdown h1 {
  font-size: 1.28rem;
}
.safe-markdown h2 {
  font-size: 1.12rem;
  padding-bottom: 0.35rem;
  border-bottom: 1px solid var(--ai-border, #30363d);
}
.safe-markdown h3,
.safe-markdown h4 {
  font-size: 0.98rem;
}
.safe-markdown p {
  white-space: pre-wrap;
  margin: 0.65em 0;
}
.safe-markdown :is(ul, ol) {
  margin: 0.65em 0;
  padding-inline-start: 1.5rem;
}
.safe-markdown li {
  margin: 0.32em 0;
}
.safe-markdown pre {
  overflow: auto;
  max-height: 420px;
  padding: 12px;
  border: 1px solid var(--ai-border, #30363d);
  border-radius: 7px;
  background: #090d12;
  color: #d2e4f7;
  font:
    0.78rem/1.55 ui-monospace,
    SFMono-Regular,
    Menlo,
    monospace;
  user-select: text;
}
.safe-markdown blockquote {
  margin: 0.75em 0;
  padding: 7px 12px;
  border-inline-start: 3px solid #58a6ff;
  background: rgba(56, 139, 253, 0.07);
  color: var(--ai-muted, #afb8c1);
  white-space: pre-wrap;
}
.safe-markdown hr {
  border: 0;
  border-top: 1px solid var(--ai-border, #30363d);
  margin: 1rem 0;
}
</style>
