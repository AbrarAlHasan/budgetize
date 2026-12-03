import { File } from "expo-file-system";
import { supabase } from "./client";
import { logError } from "@/utils/logger";

const BACKUP_BUCKET = process.env.EXPO_PUBLIC_BACKUP_BUCKET as string;
const MAX_BACKUPS = 3;

export interface CloudBackup {
  id: string;
  name: string;
  created_at: string;
  size: number;
  path: string;
}

/**
 * List all backups for a user (returns max 3 latest)
 */
export async function listBackups(
  userId: string
): Promise<{ backups: CloudBackup[]; error: Error | null }> {
  try {
    const { data, error } = await supabase.storage
      .from("transactions")
      .list(userId, {
        sortBy: { column: "created_at", order: "desc" },
        limit: MAX_BACKUPS,
      });

    if (error) {
      logError("List backups error:", error);
      return { backups: [], error };
    }

    const backups: CloudBackup[] = (data || [])
      .filter((file) => file.name.endsWith(".zip"))
      .map((file) => ({
        id: file.id || file.name,
        name: file.name,
        created_at: file.created_at || new Date().toISOString(),
        size: file.metadata?.size || 0,
        path: `${userId}/${file.name}`,
      }));

    return { backups, error: null };
  } catch (error) {
    logError("Unexpected error listing backups:", error);
    return { backups: [], error: error as Error };
  }
}

/**
 * Every backup the user has, for moving them to Google Drive.
 */
export async function listAllBackups(
  userId: string
): Promise<{ backups: CloudBackup[]; error: Error | null }> {
  const PAGE_SIZE = 100;
  const backups: CloudBackup[] = [];
  try {
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase.storage
        .from(BACKUP_BUCKET)
        .list(userId, {
          sortBy: { column: "created_at", order: "asc" },
          limit: PAGE_SIZE,
          offset,
        });
      if (error) {
        logError("List backups error:", error);
        return { backups: [], error };
      }
      for (const file of data ?? []) {
        if (file.name.endsWith(".zip")) {
          backups.push({
            id: file.id || file.name,
            name: file.name,
            created_at: file.created_at || "",
            size: file.metadata?.size || 0,
            path: `${userId}/${file.name}`,
          });
        }
      }
      if (!data || data.length < PAGE_SIZE) {
        return { backups, error: null };
      }
    }
  } catch (error) {
    logError("Unexpected error listing backups:", error);
    return { backups: [], error: error as Error };
  }
}

/**
 * Download a backup file from Supabase Storage
 */
export async function downloadBackup(
  storagePath: string,
  localFilePath: string
): Promise<{ error: Error | null }> {
  try {
    const { data, error } = await supabase.storage
      .from(BACKUP_BUCKET)
      .download(storagePath);

    if (error) {
      logError("Download error:", error);
      return { error };
    }

    if (!data) {
      return { error: new Error("No data received from storage") };
    }

    // Convert blob to base64 using FileReader (works in RN)
    const blob = data;
    const reader = new FileReader();
    
    const base64Promise = new Promise<string>((resolve, reject) => {
      reader.onload = () => {
        const result = reader.result as string;
        // Remove data URL prefix if present (e.g., "data:application/zip;base64,")
        const base64 = result.split(',')[1] || result;
        resolve(base64);
      };
      reader.onerror = () => {
        reject(new Error('Failed to read blob'));
      };
      reader.readAsDataURL(blob);
    });

    const base64Data = await base64Promise;
    
    // Convert base64 to Uint8Array
    const binaryString = atob(base64Data);
    const len = binaryString.length;
    const uint8Array = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      uint8Array[i] = binaryString.charCodeAt(i);
    }

    // Create file and write bytes using new FileSystem API
    const file = new File(localFilePath);
    file.write(uint8Array);

    return { error: null };
  } catch (error) {
    logError("Unexpected error downloading backup:", error);
    return { error: error as Error };
  }
}

/**
 * Delete a backup file from Supabase Storage
 */
export async function deleteBackup(
  storagePath: string
): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabase.storage
      .from(BACKUP_BUCKET)
      .remove([storagePath]);

    if (error) {
      logError("Delete backup error:", error);
      return { error };
    }

    return { error: null };
  } catch (error) {
    logError("Unexpected error deleting backup:", error);
    return { error: error as Error };
  }
}
