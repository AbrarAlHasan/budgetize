import { GoogleSignin, isErrorWithCode, statusCodes } from "@react-native-google-signin/google-signin";
import Constants from "expo-constants";
import { Platform } from "react-native";

import { DriveError } from "@/services/drive/errors";
import { logError } from "@/utils/logger";

/** Only the app's own hidden folder. The app cannot see the user's other files. */
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

let configured = false;

function configure(): void {
  if (configured) {
    return;
  }
  GoogleSignin.configure({
    scopes: [DRIVE_SCOPE],
    iosClientId:
      process.env.EXPO_PUBLIC_IOS_GOOGLE_CLIENT_ID ||
      (Constants.expoConfig?.extra?.googleDriveIosClientId as string | undefined),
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
    // 10 is Android's DEVELOPER_ERROR: package name or SHA-1 not registered.
    if (String(error.code) === "10") {
      return new DriveError("setup", "code 10");
    }
    if (String(error.code) === "7") {
      return new DriveError("offline");
    }
  }
  return new DriveError("request");
}

function hasDriveScope(): boolean {
  return GoogleSignin.getCurrentUser()?.scopes.includes(DRIVE_SCOPE) ?? false;
}

/** Interactive sign-in. Resolves null if the user cancels. */
export async function connectDrive(): Promise<{ email: string } | null> {
  try {
    configure();
    if (Platform.OS === "android") {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }
    const response = await GoogleSignin.signIn();
    if (response.type !== "success") {
      return null;
    }
    // Google lets users untick individual permissions.
    if (!hasDriveScope()) {
      await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
    }
    if (!hasDriveScope()) {
      await GoogleSignin.signOut();
      throw new DriveError("permission");
    }
    return { email: response.data.user.email };
  } catch (error) {
    throw toDriveError(error);
  }
}

export async function getAccessToken(): Promise<string> {
  try {
    configure();
    if (!GoogleSignin.getCurrentUser()) {
      const response = await GoogleSignin.signInSilently();
      if (response.type !== "success") {
        throw new DriveError("signed_out");
      }
    }
    return (await GoogleSignin.getTokens()).accessToken;
  } catch (error) {
    throw toDriveError(error);
  }
}

export async function discardAccessToken(token: string): Promise<void> {
  await GoogleSignin.clearCachedAccessToken(token);
}

export async function disconnectDrive(): Promise<void> {
  try {
    configure();
    await GoogleSignin.signOut();
  } catch (error) {
    throw toDriveError(error);
  }
}
