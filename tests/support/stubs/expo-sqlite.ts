import { TestDatabase } from "../db.ts";

export async function openDatabaseAsync(): Promise<TestDatabase> {
  return new TestDatabase();
}
