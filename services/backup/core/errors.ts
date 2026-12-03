export type BackupErrorCode =
  | "not_a_backup"
  | "corrupt"
  | "newer_version"
  | "unreadable_data"
  | "unknown_table"
  | "unknown_column"
  | "verification_failed";

/** An error whose message is safe to show to the user. Never put row values in it. */
export class BackupError extends Error {
  code: BackupErrorCode;

  constructor(code: BackupErrorCode, message: string) {
    super(message);
    this.name = "BackupError";
    this.code = code;
  }
}
