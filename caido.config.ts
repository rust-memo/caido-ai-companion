import { defineConfig } from "@caido-community/dev";
import vue from "@vitejs/plugin-vue";
import path from "path";
import prefixwrap from "postcss-prefixwrap";

const id = "caido-ai-companion";
export default defineConfig({
  id,
  name: "AI Companion",
  description:
    "AI Companion for Caido. Send selected traffic to Ollama, Codex, Qwen Code, or OpenClaude with redaction and structured analysis.",
  version: "0.4.3",
  author: {
    name: "rust-memo",
    email: "rust-memo@users.noreply.github.com",
    url: "https://github.com/rust-memo",
  },
  plugins: [
    {
      kind: "backend",
      id: "backend",
      root: "packages/backend",
    },
    {
      kind: "frontend",
      id: "frontend",
      root: "packages/frontend",
      backend: {
        id: "backend",
      },
      vite: {
        plugins: [vue()],
        build: {
          rollupOptions: {
            external: [
              "@caido/frontend-sdk",
              "vue",
            ],
          },
        },
        resolve: {
          alias: [
            {
              find: "@",
              replacement: path.resolve(__dirname, "packages/frontend/src"),
            },
          ],
        },
        css: {
          postcss: {
            plugins: [prefixwrap(`#plugin--${id}`)],
          },
        },
      },
    },
  ],
});
