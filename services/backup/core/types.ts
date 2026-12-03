export type SqlValue = string | number | null;

export type Row = Record<string, SqlValue>;

/** A value that could not be decrypted. It is carried and written back unchanged. */
export interface RawValue {
  $raw: string | number;
}

export type PortableValue = SqlValue | RawValue;

export type PortableRow = Record<string, PortableValue>;

export type RawTables = Record<string, Row[]>;

export type PortableTables = Record<string, PortableRow[]>;

export interface BackupSettings {
  appSettings: Record<string, unknown> | null;
  notificationPreferences: Record<string, unknown> | null;
}

export interface BackupTotals {
  income: number;
  expense: number;
}

export interface BackupManifest {
  format: "budgetize-json";
  formatVersion: number;
  schemaVersion: number;
  appVersion: string;
  platform: string;
  createdAt: string;
  counts: Record<string, number>;
  totals: BackupTotals;
  rawValues: number;
  payloadSha256: string;
}

/** A backup that is ready to be restored, whichever file it came from. */
export interface LoadedBackup {
  schemaVersion: number;
  createdAt: string | null;
  tables: PortableTables;
  settings: BackupSettings;
}

export interface SqlReader {
  getAllAsync<T>(source: string, params: SqlValue[]): Promise<T[]>;
}

export interface SqlStatement {
  executeAsync(params: SqlValue[]): Promise<unknown>;
  finalizeAsync(): Promise<void>;
}

export interface SqlWriter extends SqlReader {
  runAsync(source: string, params: SqlValue[]): Promise<unknown>;
  prepareAsync(source: string): Promise<SqlStatement>;
}

export type Sha256 = (text: string) => Promise<string>;

export type RandomBytes = (length: number) => Uint8Array;
