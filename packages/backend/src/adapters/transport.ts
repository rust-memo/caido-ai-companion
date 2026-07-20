import { type Buffer } from "buffer";
import { spawn } from "child_process";
import type { ChildProcessWithoutNullStreams } from "child_process";
import { stat } from "fs/promises";
import { homedir, platform as operatingSystem } from "os";
import { basename, delimiter, dirname, join } from "path";

/**
 * Hard timeout used when the provider does not define one of its own.
 * Adapters MUST reject after this elapses.
 */
export const DEFAULT_MAX_OUTPUT_BYTES = 64 * 1024;

/**
 * Map of well-known provider metadata baked into the build. The orchestrator
 * cross-references this map against `provider.id` so adapters can stay
 * decoupled from concrete defaults.
 */
export const PROVIDER_DEFAULTS: Record<
  "OLLAMA" | "CODEX" | "QWEN" | "CLAUDE",
  {
    defaultTimeoutSeconds: number;
    maxTimeoutSeconds: number;
    cloudOnly: boolean;
  }
> = {
  OLLAMA: {
    defaultTimeoutSeconds: 180,
    maxTimeoutSeconds: 600,
    cloudOnly: false,
  },
  CODEX: {
    defaultTimeoutSeconds: 300,
    maxTimeoutSeconds: 1800,
    cloudOnly: true,
  },
  QWEN: {
    defaultTimeoutSeconds: 300,
    maxTimeoutSeconds: 1800,
    cloudOnly: true,
  },
  CLAUDE: {
    defaultTimeoutSeconds: 300,
    maxTimeoutSeconds: 1800,
    cloudOnly: true,
  },
};

/**
 * Promise-based wrapper around `spawn`. The returned child must be killed by
 * the caller once its work is done (or to abort). `abortWithTimer` integrates
 * the timeout signal cleanly with this helper.
 */
export type SpawnHandle = {
  child: ChildProcessWithoutNullStreams;
  promise: Promise<{ stdout: string; stderr: string; exitCode: number }>;
  kill: (signal?: NodeJS.Signals) => void;
};

export function spawnProcess(
  command: string,
  args: string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    stdinPayload?: string;
    abortSignal?: AbortSignal;
    graceMs?: number;
  } = {},
): SpawnHandle {
  const launch = normalizeLaunch(command, args);
  const child = spawn(launch.command, launch.args, {
    cwd: options.cwd,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  let killed = false;
  const promise = new Promise<{
    stdout: string;
    stderr: string;
    exitCode: number;
  }>((resolve, reject) => {
    let stderr = "";
    let stdout = "";
    let aborted = false;

    const kill = (signal?: string): void => {
      if (killed) return;
      killed = true;
      try {
        (child.kill as (signal?: string | number) => void)(signal);
      } catch {
        /* best-effort */
      }
    };

    if (options.abortSignal !== undefined) {
      if (options.abortSignal.aborted) {
        aborted = true;
        kill();
        reject(new Error("Aborted before start"));
        return;
      }
      options.abortSignal.addEventListener(
        "abort",
        () => {
          aborted = true;
          kill();
          reject(new Error("Aborted by user"));
        },
        { once: true },
      );
    }

    if (options.stdinPayload !== undefined) {
      child.stdin?.on("error", () => {
        /* EPIPE if the child exited earlier */
      });
      // Caido LLRT implements Writable.write(payload) + end(), but its end()
      // does not accept Node's optional payload/encoding arguments.
      child.stdin?.write(options.stdinPayload);
      child.stdin?.end();
    } else {
      child.stdin?.end();
    }

    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    child.on("error", (error) => {
      reject(error);
    });
    child.on("close", (code) => {
      const grace = options.graceMs ?? 4_000;
      if (aborted && code === null) {
        resolve({ stdout, stderr, exitCode: -1 });
        return;
      }
      if (code === 0 || code === null) {
        if (stderr.length > grace) {
          // The child may have hung on stderr; use the recently captured
          // output but treat as failed exit.
          resolve({ stdout, stderr, exitCode: code ?? -1 });
        } else {
          resolve({ stdout, stderr, exitCode: code ?? -1 });
        }
        return;
      }
      const message =
        stderr.trim().split(/\r?\n/).slice(-1)[0] ?? `exit ${code}`;
      reject(new Error(`${command} ${args.join(" ")} → ${message}`));
    });
  });

  return {
    child,
    promise,
    kill: (signal?: string | number) => {
      try {
        (child.kill as (signal?: string | number) => void)(signal);
      } catch {
        /* best-effort */
      }
    },
  };
}

/**
 * Verify that an executable path either resolves to an existing file or is a
 * basename on PATH. Returns the resolved absolute path when available.
 */
export async function resolveExecutable(
  executable: string,
): Promise<string | undefined> {
  if (executable.length === 0) return undefined;
  if (executable.includes("/") || executable.startsWith("~")) {
    const expanded = expandHome(executable);
    try {
      const stats = await stat(expanded);
      if (stats.isFile()) return expanded;
    } catch {
      return undefined;
    }
  }
  const pathEnv = defaultSearchPath();
  const extensions =
    operatingSystem() === "win32" ? [".exe", ".cmd", ".bat", ".com", ""] : [""];
  for (const directory of pathEnv.split(delimiter)) {
    if (!directory) continue;
    for (const extension of extensions) {
      const hasExtension =
        operatingSystem() === "win32" && /\.[a-z0-9]+$/i.test(executable);
      const candidate = join(
        directory,
        hasExtension ? executable : `${executable}${extension.toLowerCase()}`,
      );
      try {
        const stats = await stat(candidate);
        if (stats.isFile()) return candidate;
      } catch {
        /* keep walking */
      }
    }
  }
  return undefined;
}

/**
 * Attempts a quick `--version` probe, returning the first line trimmed.
 * Used by the orchestrator to populate `ProviderHealth.version`.
 */
export async function probeVersion(
  executable: string,
  deadlineMs = 4_000,
): Promise<string | undefined> {
  return new Promise<string | undefined>((resolve) => {
    let settled = false;
    const launch = normalizeLaunch(executable, ["--version"]);
    const child = spawn(launch.command, launch.args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        (child.kill as (signal?: string | number) => void)(9);
      } catch {
        /* noop */
      }
      resolve(undefined);
    }, deadlineMs);

    let buffer = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf-8");
      if (buffer.length > 4_096) {
        buffer = buffer.slice(0, 4_096);
      }
    });
    child.on("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(undefined);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (code !== 0) {
        resolve(undefined);
        return;
      }
      const first = buffer.split(/\r?\n/)[0]?.trim() ?? "";
      resolve(first.length > 0 ? first : undefined);
    });
  });
}

/** Run NVM-installed JavaScript CLIs with their sibling Node binary directly. */
export function normalizeLaunch(
  executable: string,
  args: string[],
): { command: string; args: string[] } {
  const cli = basename(executable).toLowerCase();
  const nvmExecutable = executable.includes("/.nvm/versions/node/");
  if (
    nvmExecutable &&
    (cli === "qwen" || cli === "openclaude" || cli === "codex")
  ) {
    return {
      command: join(dirname(executable), "node"),
      args: [executable, ...args],
    };
  }
  return { command: executable, args };
}

/** Ensures an env-node shebang uses the Node installation beside the CLI. */
export function environmentForExecutable(
  executable: string,
  extra: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  const currentPath = defaultSearchPath();
  const executableDirectory = executable.includes("/")
    ? dirname(executable)
    : "";
  return {
    HOME: homedir(),
    PATH:
      executableDirectory.length > 0
        ? `${executableDirectory}${delimiter}${currentPath}`
        : currentPath,
    ...extra,
  };
}

function expandHome(p: string): string {
  if (!p.startsWith("~")) return p;
  return `${homedir()}${p.slice(1)}`;
}

function defaultSearchPath(): string {
  const separator = delimiter;
  const home = homedir();
  return [
    join(home, ".nvm", "versions", "node", "v22.23.1", "bin"),
    "/usr/local/sbin",
    "/usr/local/bin",
    "/usr/sbin",
    "/usr/bin",
    "/sbin",
    "/bin",
  ].join(separator);
}
