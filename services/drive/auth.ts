import Constants from "expo-constants";
import { Platform } from "react-native";
import {
  GoogleOneTapSignIn,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from "react-native-nitro-google-signin";

import { DriveError } from "@/services/drive/errors";
import { logError } from "@/utils/logger";

/** Only the app's own hidden folder. The app cannot see the user's other files. */
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

let configured = false;

function configure(): void {
  if (configured) {
    return;
  }
  const extra = Constants.expoConfig?.extra;
  const webClientId = extra?.googleWebClientId as string | undefined;
  if (!webClientId) {
    throw new DriveError("setup", "Google web client ID is missing");
  }
  GoogleOneTapSignIn.configure({
    webClientId,
    iosClientId: extra?.googleIosClientId as string | undefined,
    scopes: [DRIVE_SCOPE],
  });
  configured = true;
}

function toDriveError(error: unknown): DriveError {
  if (error instanceof DriveError) {
    return error;
  }
  logError("Google sign-in error:", error);
  if (isErrorWithCode(error)) {
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return new DriveError("setup", "Google Play services are unavailable");
    }
    // Android: package name or SHA-1 not registered, or wrong web client ID.
    if (error.code === statusCodes.DEVELOPER_ERROR) {
      return new DriveError("setup", "developer error");
    }
    if (error.code === statusCodes.SIGN_IN_REQUIRED) {
      return new DriveError("signed_out");
    }
    if (/network/i.test(error.message)) {
      return new DriveError("offline");
    }
  }
  return new DriveError("request");
}

function hasDriveScope(): boolean {
  return GoogleOneTapSignIn.getCurrentUser()?.scopes.includes(DRIVE_SCOPE) ?? false;
}

/** Interactive sign-in. Resolves null if the user cancels. */
export async function connectDrive(): Promise<{ email: string } | null> {
  try {
    configure();
    await GoogleOneTapSignIn.checkPlayServices();
    const response = await GoogleOneTapSignIn.presentExplicitSignIn();
    if (response.type === "cancelled") {
      return null;
    }
    if (!isSuccessResponse(response)) {
      throw new DriveError("request", "no Google account was returned");
    }
    // Signing in does not grant Drive access on Android, and Google lets users untick it.
    if (!hasDriveScope()) {
      await GoogleOneTapSignIn.requestScopes([DRIVE_SCOPE]);
    }
    if (!hasDriveScope()) {
      await GoogleOneTapSignIn.signOut();
      throw new DriveError("permission");
    }
    return { email: response.data.user.email ?? "" };
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) {
      await GoogleOneTapSignIn.signOut();
      return null;
    }
    throw toDriveError(error);
  }
}

export async function getAccessToken(): Promise<string> {
  try {
    configure();
    if (!GoogleOneTapSignIn.getCurrentUser()) {
      // iOS restores the session silently. Android keeps it stored, and signIn() there shows UI.
      if (Platform.OS !== "ios" || !isSuccessResponse(await GoogleOneTapSignIn.signIn())) {
        throw new DriveError("signed_out");
      }
    }
    return (await GoogleOneTapSignIn.getTokens()).accessToken;
  } catch (error) {
    throw toDriveError(error);
  }
}

export async function discardAccessToken(token: string): Promise<void> {
  await GoogleOneTapSignIn.clearCachedAccessToken(token);
}

export async function disconnectDrive(): Promise<void> {
  try {
    configure();
    await GoogleOneTapSignIn.signOut();
  } catch (error) {
    throw toDriveError(error);
  }
}
