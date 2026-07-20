import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      reportsDirectory: "coverage",
      include: [
        "packages/backend/src/actionExecutor.ts",
        "packages/backend/src/actions.ts",
        "packages/backend/src/adapters/codex.ts",
        "packages/backend/src/adapters/ollama.ts",
        "packages/backend/src/adapters/qwen.ts",
        "packages/backend/src/orchestrator.ts",
        "packages/backend/src/redactor.ts",
        "packages/backend/src/store.ts",
      ],
      thresholds: {
        statements: 45,
        branches: 40,
        functions: 45,
        lines: 50,
      },
    },
  },
});
