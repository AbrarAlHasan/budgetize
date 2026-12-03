import assert from "node:assert/strict";
import { test } from "node:test";

import { BackupError } from "../../services/backup/core/errors.ts";
import {
  backupDate,
  isMigratedBackup,
  migrateOldBackups,
  TransferError,
  type CopiedFile,
  type MigrationPorts,
  type OldBackup,
} from "../../services/backup/core/migration.ts";
import { selectBackupsToDelete } from "../../services/backup/core/retention.ts";

const old = (id: string, size = 3): OldBackup => ({
  id,
  name: `${id}.zip`,
  createdAt: "2026-03-04T05:06:07.123456+00:00",
  size,
  path: `user/${id}.zip`,
});

/** A pretend server and Drive. `drive` survives between runs. */
function setup(backups: OldBackup[], overrides: Partial<MigrationPorts> = {}) {
  const drive: (CopiedFile & { name: string })[] = [];
  const ports: MigrationPorts = {
    listOldBackups: async () => backups,
    listDriveFiles: async () => [...drive],
    download: async (backup) => ({ bytes: new Uint8Array(backup.size || 3), md5: backup.id }),
    inspect: async () => ({ transactions: 7 }),
    upload: async (name, bytes, appProperties) => {
      const file = {
        id: `drive-${drive.length}`,
        name,
        size: String(bytes.length),
        md5Checksum: appProperties.legacyId,
        appProperties,
      };
      drive.push(file);
      return file;
    },
    removeFromDrive: async (id) => {
      drive.splice(drive.findIndex((file) => file.id === id), 1);
    },
    ...overrides,
  };
  return { drive, ports };
}

test("old backups are copied unchanged and keep their original date", async () => {
  const { drive, ports } = setup([old("a"), old("b")]);
  const result = await migrateOldBackups(ports);
  assert.deepEqual(result, { found: 2, moved: 2, broken: [] });
  assert.deepEqual(drive.map((file) => file.name), ["a.zip", "b.zip"]);
  assert.equal(isMigratedBackup(drive[0]), true);
  assert.equal(drive[0].appProperties?.transactions, "7");
  assert.equal(
    backupDate({ createdTime: "2026-12-01T00:00:00.000Z", appProperties: drive[0].appProperties }),
    "2026-03-04T05:06:07.123Z",
  );
});

test("running again does not copy anything twice", async () => {
  const { drive, ports } = setup([old("a"), old("b")]);
  await migrateOldBackups(ports);
  const again = await migrateOldBackups(ports);
  assert.equal(again.moved, 2);
  assert.equal(drive.length, 2);
});

test("an interrupted run resumes where it stopped", async () => {
  let offline = true;
  const { drive, ports } = setup([old("a"), old("b")]);
  const download = ports.download;
  ports.download = async (backup) => {
    if (offline && backup.id === "b") {
      throw new Error("offline");
    }
    return download(backup);
  };
  await assert.rejects(migrateOldBackups(ports), /offline/);
  assert.equal(drive.length, 1);
  offline = false;
  assert.equal((await migrateOldBackups(ports)).moved, 2);
  assert.equal(drive.length, 2);
});

test("a broken file is reported and the rest are still moved", async () => {
  const { drive, ports } = setup([old("a", 4), old("b")]);
  ports.inspect = async (bytes) => {
    if (bytes.length === 4) {
      throw new BackupError("corrupt", "damaged");
    }
    return { transactions: 1 };
  };
  const result = await migrateOldBackups(ports);
  assert.deepEqual(result.broken.map((backup) => backup.id), ["a"]);
  assert.equal(result.moved, 1);
  assert.deepEqual(drive.map((file) => file.name), ["b.zip"]);
});

test("a file from a newer version is copied, not called broken", async () => {
  const { drive, ports } = setup([old("a")], {
    inspect: async () => {
      throw new BackupError("newer_version", "newer");
    },
  });
  assert.deepEqual((await migrateOldBackups(ports)).broken, []);
  assert.equal(drive[0].appProperties?.transactions, undefined);
});

test("problems that are not the file's fault stop the run", async () => {
  const cannotCheck = setup([], {
    listOldBackups: async () => {
      throw new Error("could not check");
    },
  });
  await assert.rejects(migrateOldBackups(cannotCheck.ports), /could not check/);

  const fullPhone = setup([old("a")], {
    inspect: async () => {
      throw new Error("no space left");
    },
  });
  await assert.rejects(migrateOldBackups(fullPhone.ports), /no space/);

  const shortDownload = setup([old("a", 10)], {
    download: async () => ({ bytes: new Uint8Array(4), md5: "a" }),
  });
  await assert.rejects(migrateOldBackups(shortDownload.ports), TransferError);
  assert.equal(shortDownload.drive.length, 0);
});

test("an upload that arrives damaged is removed and retried later", async () => {
  const { drive, ports } = setup([old("a")]);
  const upload = ports.upload;
  ports.upload = async (...args) => ({ ...(await upload(...args)), md5Checksum: "different" });
  await assert.rejects(migrateOldBackups(ports), TransferError);
  assert.equal(drive.length, 0);
});

test("nothing on the server means nothing to do, even if Drive is unreachable", async () => {
  const { ports } = setup([], {
    listDriveFiles: async () => {
      throw new Error("unused");
    },
  });
  assert.deepEqual(await migrateOldBackups(ports), { found: 0, moved: 0, broken: [] });
});

test("automatic cleanup never removes moved backups", () => {
  const backup = (id: string, day: number, transactions: number, migrated = false) => ({
    id,
    createdAt: `2026-01-${String(day).padStart(2, "0")}T00:00:00.000Z`,
    transactions,
    migrated,
  });
  const backups = [
    backup("old1", 1, 999, true),
    backup("old2", 2, 1, true),
    backup("d1", 10, 50),
    ...[2, 3, 4, 5, 6, 7].map((n) => backup(`d${n}`, 10 + n, 5)),
  ];
  assert.deepEqual(selectBackupsToDelete(backups, "d7"), ["d2"]);
});

test("only the three newest backups are moved, newest first", async () => {
  const backups = [3, 5, 1, 4, 2].map((day) => ({
    ...old(`day${day}`),
    createdAt: `2026-01-0${day}T00:00:00.000Z`,
  }));
  const { drive, ports } = setup(backups);
  const result = await migrateOldBackups(ports);
  assert.deepEqual(drive.map((file) => file.name), ["day5.zip", "day4.zip", "day3.zip"]);
  assert.deepEqual(result, { found: 3, moved: 3, broken: [] });
});
