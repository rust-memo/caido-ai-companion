import type { Database, Parameter, RunResult } from "sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CompanionStore, DEFAULT_SETTINGS } from "./store";
import type { CreateSessionInput } from "./types";

class FakeDatabase {
  readonly prepared: Array<{ sql: string; calls: number }> = [];
  exec = vi.fn(async () => undefined);

  prepare(sql: string): Promise<{
    run: (...params: Parameter[]) => Promise<RunResult>;
    all: <T>(...params: Parameter[]) => Promise<T[]>;
    get: <T>(...params: Parameter[]) => Promise<T | undefined>;
  }> {
    const entry = { sql, calls: 0 };
    this.prepared.push(entry);
    const run = async (...params: Parameter[]): Promise<RunResult> => {
      entry.calls++;
      applyStatement(sql, [...params]);
      return { changes: 1, lastInsertRowid: 1 };
    };
    const all = async <T>(...params: Parameter[]): Promise<T[]> => {
      entry.calls++;
      return queryRows(sql, params) as T[];
    };
    const get = async <T>(...params: Parameter[]): Promise<T | undefined> => {
      entry.calls++;
      return (queryRows(sql, params)[0] as T | undefined) ?? undefined;
    };
    return Promise.resolve({ run, all, get });
  }
}

const tableState: Map<string, Array<Record<string, unknown>>> = new Map();

function tableName(sql: string): string | undefined {
  const insertMatch = sql.match(/INSERT INTO (\w+)/i);
  if (insertMatch !== null) return insertMatch[1];
  const updateMatch = sql.match(/UPDATE (\w+)/i);
  if (updateMatch !== null) return updateMatch[1];
  const deleteMatch = sql.match(/DELETE FROM (\w+)/i);
  if (deleteMatch !== null) return deleteMatch[1];
  // For SELECT with subqueries, find the main FROM (the one followed by WHERE at top level).
  const mainFrom = sql.match(/FROM (\w+)\s+WHERE\s+/gi);
  if (mainFrom !== null && mainFrom.length > 0) {
    const last = mainFrom[mainFrom.length - 1];
    if (last !== undefined) {
      const t = last.match(/FROM (\w+)/i);
      if (t !== null) return t[1];
    }
  }
  const fromMatch = sql.match(/FROM (\w+)/i);
  if (fromMatch !== null) return fromMatch[1];
  return undefined;
}

function parseInsertColumns(sql: string): string[] {
  const match = sql.match(/INSERT INTO \w+\s*\(([^)]+)\)/i);
  if (match === null || match[1] === undefined) return [];
  return match[1].split(",").map((c) => c.trim());
}

function applyStatement(sql: string, params: Parameter[]): void {
  const table = tableName(sql);
  if (table === undefined) return;
  const list = tableState.get(table) ?? [];

  if (/^\s*INSERT/i.test(sql)) {
    const columns = parseInsertColumns(sql);
    const row: Record<string, unknown> = {};
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      if (col !== undefined) {
        row[col] = params[i];
      }
    }
    list.push(row);
    tableState.set(table, list);
    return;
  }

  if (/^\s*UPDATE/i.test(sql)) {
    const setMatch = sql.match(/SET\s+(.+?)\s+WHERE/i);
    const setClause = setMatch?.[1];
    if (setClause !== undefined) {
      const setParts = setClause.split(",").map((s) => s.trim());
      const setValues: Array<{ col: string; val: unknown }> = [];
      let paramIdx = 0;
      for (const part of setParts) {
        const eqIdx = part.indexOf("=");
        if (eqIdx !== -1) {
          const col = part.slice(0, eqIdx).trim();
          const rhs = part.slice(eqIdx + 1).trim();
          if (rhs === "?") {
            setValues.push({ col, val: params[paramIdx] });
            paramIdx++;
          } else if (rhs.startsWith("COALESCE")) {
            setValues.push({ col, val: params[paramIdx] });
            paramIdx++;
          } else {
            setValues.push({ col, val: rhs.replace(/'/g, "") });
          }
        }
      }
      for (const row of list) {
        for (const sv of setValues) {
          row[sv.col] = sv.val;
        }
      }
    }
    tableState.set(table, list);
    return;
  }

  if (/^\s*DELETE/i.test(sql)) {
    const whereMatch = sql.match(/WHERE\s+(.+)/i);
    if (whereMatch !== null && whereMatch[1] !== undefined) {
      const remaining: Array<Record<string, unknown>> = [];
      for (const row of list) {
        let matches = true;
        const conditions: string[] = whereMatch[1].split(/\s+AND\s+/i);
        let paramIdx = 0;
        for (const cond of conditions) {
          const eqIdx = cond.indexOf("=");
          if (eqIdx !== -1) {
            const col = cond.slice(0, eqIdx).trim();
            if (
              typeof params[paramIdx] === "string" &&
              row[col] !== params[paramIdx]
            ) {
              matches = false;
            }
            paramIdx++;
          }
        }
        if (!matches) remaining.push(row);
      }
      tableState.set(table, remaining);
    }
    return;
  }
}

function queryRows(
  sql: string,
  params: Parameter[] = [],
): Array<Record<string, unknown>> {
  const table = tableName(sql);
  if (table === undefined) return [];
  const list = tableState.get(table) ?? [];

  const whereMatch = sql.match(/WHERE\s+(\w+)\s*=\s*\?/i);
  if (whereMatch !== null && whereMatch[1] !== undefined) {
    const col = whereMatch[1];
    const param = params[0];
    return list.filter((row) => row[col] === param);
  }

  return list;
}

describe("CompanionStore", () => {
  let store: CompanionStore;
  let db: FakeDatabase;
  let sdk: { meta: { db: () => Promise<Database> } };

  beforeEach(async () => {
    tableState.clear();
    db = new FakeDatabase();
    sdk = { meta: { db: () => Promise.resolve(db as unknown as Database) } };
    store = new CompanionStore();
    await store.initialize(sdk as never);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns default settings when none are stored", async () => {
    const settings = await store.getSettings();
    expect(settings.defaultProvider).toBe(DEFAULT_SETTINGS.defaultProvider);
  });

  it("creates a session and returns a summary", async () => {
    const input: CreateSessionInput = {
      title: "Test",
      taskMode: "EXPLAIN",
      provider: "OLLAMA",
      language: "AUTO",
    };
    const summary = await store.createSession("proj-1", input);
    expect(summary.title).toBe("Test");
    expect(summary.projectId).toBe("proj-1");
  });

  it("appends a user message and bumps session.updated_at", async () => {
    const summary = await store.createSession("proj-1", {
      title: "Demo",
      taskMode: "CHAT",
      provider: "OLLAMA",
      language: "AUTO",
    });
    const message = await store.appendMessage(summary.id, {
      sessionId: summary.id,
      role: "user",
      kind: "TEXT",
      content: "hello",
    });
    expect(message.role).toBe("user");
    expect(message.sessionId).toBe(summary.id);
  });

  it("renames a session and returns the updated summary", async () => {
    const summary = await store.createSession("proj-1", {
      title: "Old",
      taskMode: "CHAT",
      provider: "OLLAMA",
      language: "AUTO",
    });
    const updated = await store.renameSession(summary.id, "New name");
    expect(updated?.title).toBe("New name");
  });

  it("switches the provider for a session", async () => {
    const summary = await store.createSession("proj-1", {
      title: "Demo",
      taskMode: "CHAT",
      provider: "OLLAMA",
      language: "EN",
    });
    const updated = await store.switchProvider(
      summary.id,
      "CODEX",
      "gpt-5",
      undefined,
    );
    expect(updated?.provider).toBe("CODEX");
    expect(updated?.model).toBe("gpt-5");
  });
});
