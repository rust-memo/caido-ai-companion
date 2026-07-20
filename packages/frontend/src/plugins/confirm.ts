import type { App, InjectionKey } from "vue";
import { inject } from "vue";

export type ConfirmOptions = {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  input?: {
    label: string;
    placeholder?: string;
    expectedValue?: string;
  };
};

export type ConfirmResult =
  { confirmed: true; input?: string } | { confirmed: false };

export type ConfirmFunction = (
  options: ConfirmOptions,
) => Promise<ConfirmResult>;

const CONFIRM_KEY: InjectionKey<ConfirmFunction> = Symbol(
  "ai-companion-confirm",
);

export const ConfirmPlugin = {
  install(app: App) {
    const confirm = makeConfirm();
    app.provide(CONFIRM_KEY, confirm);
  },
};

export function useConfirm(): ConfirmFunction {
  const fn = inject(CONFIRM_KEY);
  if (fn === undefined) throw new Error("Confirm plugin not installed");
  return fn;
}

function makeConfirm(): ConfirmFunction {
  return async (options) => {
    return fallback(options);
  };
}

function fallback(options: ConfirmOptions): Promise<ConfirmResult> {
  return new Promise<ConfirmResult>((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "ai-companion-modal-overlay";
    const card = document.createElement("div");
    card.className = `ai-companion-modal${options.danger === true ? " danger" : ""}`;
    const title = document.createElement("h3");
    title.className = "ai-companion-modal-title";
    title.textContent = options.title;
    const body = document.createElement("p");
    body.className = "ai-companion-modal-body";
    body.textContent = options.body;
    card.appendChild(title);
    card.appendChild(body);

    let entered = "";
    if (options.input !== undefined) {
      const inputLabel = document.createElement("label");
      inputLabel.className = "ai-companion-modal-input-label";
      inputLabel.textContent = options.input.label;
      const input = document.createElement("input");
      input.className = "ai-companion-modal-input";
      input.placeholder = options.input.placeholder ?? "";
      input.addEventListener("input", () => {
        entered = input.value;
        confirmButton.disabled = !validateInput(options, entered);
      });
      inputLabel.appendChild(input);
      card.appendChild(inputLabel);
    }

    const buttons = document.createElement("div");
    buttons.className = "ai-companion-modal-buttons";
    const cancelButton = document.createElement("button");
    cancelButton.className = "ai-companion-button secondary";
    cancelButton.textContent = options.cancelLabel ?? "Cancel";
    const confirmButton = document.createElement("button");
    confirmButton.className = `ai-companion-button ${options.danger === true ? "danger" : "primary"}`;
    confirmButton.textContent = options.confirmLabel ?? "Confirm";
    confirmButton.disabled =
      options.input !== undefined && options.input.expectedValue !== undefined
        ? true
        : false;
    cancelButton.addEventListener("click", () => {
      cleanup();
      resolve({ confirmed: false });
    });
    confirmButton.addEventListener("click", () => {
      cleanup();
      resolve({
        confirmed: true,
        input: entered.length > 0 ? entered : undefined,
      });
    });
    buttons.appendChild(cancelButton);
    buttons.appendChild(confirmButton);
    card.appendChild(buttons);
    overlay.appendChild(card);
    const host =
      document.getElementById("plugin--caido-ai-companion") ?? document.body;
    host.appendChild(overlay);
    function cleanup(): void {
      try {
        host.removeChild(overlay);
      } catch {
        /* noop */
      }
    }
    function validateInput(o: ConfirmOptions, value: string): boolean {
      if (o.input?.expectedValue === undefined) return true;
      return value.trim() === o.input.expectedValue;
    }
  });
}
