/**
 * Minimal type declarations for the `sqlite` module referenced by
 * `@caido/sdk-backend`. These mirror the subset of the SQLite API that the
 * Caido plugin SDK exposes via `MetaSDK.db()`.
 *
 * The full Caido runtime provides these types; this file bridges the gap for
 * the local type-checker so it can resolve `import type { Database } from "sqlite"`.
 */

declare module "sqlite" {
  export interface Statement {
    all<T = Record<string, unknown>>(...params: Parameter[]): Promise<T[]>;
    get<T = Record<string, unknown>>(
      ...params: Parameter[]
    ): Promise<T | undefined>;
    run(...params: Parameter[]): Promise<RunResult>;
  }

  export interface Database {
    exec(sql: string): Promise<void>;
    prepare(sql: string): Promise<Statement>;
  }

  export type Parameter = string | number | boolean | null | undefined;

  export interface RunResult {
    changes: number;
    lastInsertRowid: number | bigint;
  }
}

export {};
