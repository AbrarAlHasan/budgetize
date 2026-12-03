import { fetch, type FetchRequestInit } from "expo/fetch";

import { discardAccessToken, getAccessToken } from "@/services/drive/auth";
import { DriveError } from "@/services/drive/errors";
import { logError } from "@/utils/logger";

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";
const FILE_FIELDS = "id,name,size,createdTime,md5Checksum,appProperties";

export interface DriveFile {
  id: string;
  name: string;
  size?: string;
  createdTime: string;
  md5Checksum?: string;
  appProperties?: Record<string, string>;
}

async function request(url: string, init: FetchRequestInit = {}, isRetry = false) {
  const token = await getAccessToken();
  let response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch (error) {
    logError("Drive request failed:", error);
    throw new DriveError("offline");
  }
  if (response.ok) {
    return response;
  }
  if (response.status === 401 && !isRetry) {
    await discardAccessToken(token);
    return request(url, init, true);
  }
  const body = await response.text().catch(() => "");
  logError(`Drive responded ${response.status}`);
  if (response.status === 401) {
    throw new DriveError("signed_out");
  }
  if (body.includes("storageQuotaExceeded")) {
    throw new DriveError("storage_full");
  }
  if (body.includes("insufficientPermissions") || body.includes("insufficientScopes")) {
    throw new DriveError("permission");
  }
  if (body.includes("accessNotConfigured") || body.includes("SERVICE_DISABLED")) {
    throw new DriveError("setup", "Drive API is not enabled");
  }
  throw new DriveError("request", `status ${response.status}`);
}

/** Every file in the app's hidden folder, newest first. */
export async function listDriveFiles(): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const query = [
      "spaces=appDataFolder",
      "pageSize=100",
      "orderBy=createdTime%20desc",
      `fields=${encodeURIComponent(`nextPageToken,files(${FILE_FIELDS})`)}`,
      pageToken ? `pageToken=${encodeURIComponent(pageToken)}` : "",
    ]
      .filter(Boolean)
      .join("&");
    const page = (await (await request(`${API}?${query}`)).json()) as {
      files?: DriveFile[];
      nextPageToken?: string;
    };
    files.push(...(page.files ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files;
}

export async function uploadDriveFile(
  name: string,
  bytes: Uint8Array,
  appProperties: Record<string, string>,
): Promise<DriveFile> {
  const session = await request(
    `${UPLOAD_API}?uploadType=resumable&fields=${encodeURIComponent(FILE_FIELDS)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "application/octet-stream",
        "X-Upload-Content-Length": String(bytes.length),
      },
      body: JSON.stringify({ name, parents: ["appDataFolder"], appProperties }),
    },
  );
  const location = session.headers.get("location");
  if (!location) {
    throw new DriveError("request", "no upload address");
  }
  const uploaded = await request(location, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: bytes as Uint8Array<ArrayBuffer>,
  });
  return (await uploaded.json()) as DriveFile;
}

export async function downloadDriveFile(id: string): Promise<Uint8Array> {
  const response = await request(`${API}/${encodeURIComponent(id)}?alt=media`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function deleteDriveFile(id: string): Promise<void> {
  await request(`${API}/${encodeURIComponent(id)}`, { method: "DELETE" });
}
