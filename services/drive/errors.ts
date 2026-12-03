export type DriveErrorCode =
  | "signed_out"
  | "permission"
  | "offline"
  | "storage_full"
  | "setup"
  | "verification"
  | "request";

const MESSAGES: Record<DriveErrorCode, string> = {
  signed_out: "Please connect Google Drive again.",
  permission:
    "Budgetize needs permission to store its backups in Google Drive. Connect again and allow it.",
  offline: "Could not reach Google Drive. Check your internet connection and try again.",
  storage_full: "Your Google Drive is full. Free up some space and try again.",
  setup: "Google sign-in is not set up correctly for this version of the app.",
  verification: "The backup did not arrive intact, so it was discarded. Please try again.",
  request: "Google Drive could not complete the request. Please try again.",
};

export class DriveError extends Error {
  code: DriveErrorCode;

  constructor(code: DriveErrorCode, detail?: string) {
    super(detail ? `${MESSAGES[code]} (${detail})` : MESSAGES[code]);
    this.name = "DriveError";
    this.code = code;
  }
}
