import { defaultConfig } from "@caido/eslint-config";

/** @type {import('eslint').Linter.Config } */
export default [
  ...defaultConfig(),
  {
    // Caido runs the frontend in its bundled Chromium shell and the backend in
    // QuickJS/Node-compatible hosts. Opera Mini compatibility is not a runtime
    // target for this plugin.
    rules: {
      "compat/compat": "off",
    },
  },
  {
    files: [
      "packages/backend/src/env.d.ts",
      "packages/backend/src/store.ts",
      "packages/frontend/src/views/ChatView.vue",
    ],
    rules: {
      // SQLite rows and DOM element refs use null as part of their native APIs.
      "@typescript-eslint/no-restricted-types": "off",
    },
  },
  {
    files: ["**/*.test.ts"],
    rules: {
      "@typescript-eslint/await-thenable": "off",
      "@typescript-eslint/require-await": "off",
    },
  },
];
