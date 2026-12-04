import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import type { SqlValue } from "../../services/backup/core/types.ts";

/** The slice of the expo-sqlite API the app uses, backed by node:sqlite. */
export class TestDatabase {
  raw: DatabaseSync;

  constructor(location = ":memory:") {
    // expo-sqlite leaves foreign keys off, node:sqlite turns them on.
    this.raw = new DatabaseSync(location, { enableForeignKeyConstraints: false });
  }

  async execAsync(source: string): Promise<void> {
    this.raw.exec(source);
  }

  async getAllAsync<T>(source: string, params: SqlValue[] = []): Promise<T[]> {
    return this.raw.prepare(source).all(...params).map((row) => ({ ...row })) as T[];
  }

  async runAsync(source: string, params: SqlValue[] = []) {
    const result = this.raw.prepare(source).run(...params);
    return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
  }

  async prepareAsync(source: string) {
    const statement = this.raw.prepare(source);
    return {
      executeAsync: async (params: SqlValue[]) => statement.run(...params),
      finalizeAsync: async () => {},
    };
  }

  async transaction(task: () => Promise<void>): Promise<void> {
    this.raw.exec("BEGIN");
    try {
      await task();
      this.raw.exec("COMMIT");
    } catch (error) {
      this.raw.exec("ROLLBACK");
      throw error;
    }
  }
}

export const sha256 = async (text: string): Promise<string> =>
  createHash("sha256").update(text, "utf8").digest("hex");
