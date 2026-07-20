import { describe, expect, it, vi } from "vitest";

import {
  normalizeLaunch,
  probeVersion,
  resolveExecutable,
  spawnProcess,
} from "./adapters/transport";

vi.mock("fs/promises", () => ({
  stat: vi.fn(async (path: string) => {
    if (path.includes("missing"))
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    return { isFile: () => true };
  }),
  mkdtemp: vi.fn(async () => "/tmp/companion-test"),
  rm: vi.fn(async () => undefined),
  mkdir: vi.fn(async () => undefined),
}));

describe("transport", () => {
  it("resolves executable to itself on PATH", async () => {
    const resolved = await resolveExecutable("not-found-bin");
    // The mocked stat always succeeds; we just make sure it returns a string.
    expect(resolved).toContain("not-found-bin");
  });

  it("returns undefined for missing executables with a path", async () => {
    const resolved = await resolveExecutable("/missing/file");
    expect(resolved).toBeUndefined();
  });

  it("spawns a process and consumes its stdout", async () => {
    const handle = await spawnProcess("echo", ["hello"], {
      stdinPayload: "",
    });
    const result = await handle.promise;
    expect(result.stdout.trim()).toBe("hello");
  });

  it("writes the payload before closing child stdin", async () => {
    const handle = await spawnProcess(
      "node",
      [
        "-e",
        "let value='';process.stdin.on('data',c=>value+=c);process.stdin.on('end',()=>process.stdout.write(value))",
      ],
      { stdinPayload: "CAIDO_STDIN_OK" },
    );
    const result = await handle.promise;
    expect(result.stdout).toBe("CAIDO_STDIN_OK");
  });

  it("launches NVM JavaScript CLIs with their sibling Node binary", () => {
    expect(
      normalizeLaunch("/home/user/.nvm/versions/node/v22/bin/qwen", [
        "--version",
      ]),
    ).toEqual({
      command: "/home/user/.nvm/versions/node/v22/bin/node",
      args: ["/home/user/.nvm/versions/node/v22/bin/qwen", "--version"],
    });
  });

  it("aborts the process when the abort signal fires", async () => {
    const controller = new AbortController();
    const handle = await spawnProcess(
      "node",
      ["-e", "setTimeout(()=>{}, 60000)"],
      { abortSignal: controller.signal },
    );
    controller.abort();
    await expect(handle.promise).rejects.toThrow();
  });

  it("returns undefined when probing a missing version", async () => {
    const version = await probeVersion("definitely-not-installed");
    expect(version).toBeUndefined();
  });
});
