import { createApp } from "vue";

import App from "./App.vue";
import { ConfirmPlugin } from "./plugins/confirm";
import { SDKPlugin } from "./sdk";
import "./styles/ai-companion.css";
import type { FrontendSDK } from "./types";

const PAGE = "/ai-companion";
const COMMAND = "ai-companion.send-selection";

export const init = (target: FrontendSDK): void => {
  const app = createApp(App);
  app.use(SDKPlugin, target);
  app.use(ConfirmPlugin);
  const root = document.createElement("div");
  Object.assign(root.style, {
    height: "100%",
    width: "100%",
  });
  root.id = "plugin--caido-ai-companion";
  app.mount(root);

  target.navigation.addPage(PAGE, { body: root });
  target.sidebar.registerItem("AI Companion", PAGE, {
    icon: "fas fa-wand-magic-sparkles",
  });
  target.commands.register(COMMAND, {
    name: "Send to AI Companion",
    group: "AI Companion",
    when: (context) =>
      context.type !== "BaseContext" &&
      (context.type !== "RequestRowContext" || context.requests.length > 0),
    run: (context) => {
      target.navigation.goTo(PAGE);
      if (context.type === "RequestRowContext") {
        void target.backend
          .selectRequests(
            context.requests.map((request) => request.id),
            "RequestRow",
          )
          .catch((error: unknown) => showError(target, error));
      } else if (context.type === "ResponseContext") {
        void target.backend
          .selectRequests([context.request.id], "Response")
          .catch((error: unknown) => showError(target, error));
      } else if (context.type === "RequestContext") {
        const request = context.request;
        if ("id" in request && typeof request.id === "string") {
          void target.backend
            .selectRequests([request.id], "Request")
            .catch((error: unknown) => showError(target, error));
        } else {
          void target.backend
            .selectRaw(request.raw, "Request")
            .catch((error: unknown) => showError(target, error));
        }
      }
    },
  });
  for (const type of ["RequestRow", "Request", "Response"] as const) {
    target.menu.registerItem({
      type,
      commandId: COMMAND,
      leadingIcon: "fas fa-wand-magic-sparkles",
    });
  }
};

function showError(sdk: FrontendSDK, error: unknown): void {
  sdk.window.showToast(
    error instanceof Error
      ? error.message
      : "Could not send the selection to AI Companion",
    { variant: "error" },
  );
}
