import { inject } from "vue";
import type { App, InjectionKey } from "vue";

import type { CompanionAPI, FrontendSDK } from "./types";

const SDK_KEY: InjectionKey<FrontendSDK> = Symbol("ai-companion-sdk");
const API_KEY: InjectionKey<CompanionAPI> = Symbol("ai-companion-api");

/**
 * SDKPlugin installs both the raw Caido SDK and a typed companion API helper.
 * Vue components call `useSDK()` for the native SDK and `useAPI()` for the
 * strongly-typed RPC façade.
 */
export const SDKPlugin = {
  install(app: App, sdk: FrontendSDK) {
    app.provide(SDK_KEY, sdk);
    app.provide(API_KEY, sdk.backend);
  },
};

export function useSDK(): FrontendSDK {
  const sdk = inject(SDK_KEY);
  if (sdk === undefined) throw new Error("Caido SDK is unavailable");
  return sdk;
}

export function useAPI(): CompanionAPI {
  const api = inject(API_KEY);
  if (api === undefined) throw new Error("Companion API is not installed");
  return api;
}
