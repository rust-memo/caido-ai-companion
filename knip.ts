import type { RawConfigurationOrFn } from "knip/dist/types/config.js";

const config: RawConfigurationOrFn = {
  // Shared API types are intentionally exported from their defining module
  // even when their only current consumer is another exported contract.
  ignoreExportsUsedInFile: { type: true, interface: true },
  workspaces: {
    ".": {
      entry: ["caido.config.ts"],
    },
    "packages/backend": {
      project: ["src/**/*.ts"],
      ignoreDependencies: ["caido", "sqlite"],
    },
    "packages/frontend": {
      entry: ["src/index.ts"],
      project: ["src/**/*.{ts,tsx,vue}"],
    },
  },
};

export default config;
