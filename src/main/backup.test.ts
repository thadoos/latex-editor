import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createBackup, type BackupEntry } from "./backup";
import { makeProject } from "./test-support";

const ENTRIES: readonly BackupEntry[] = [
  { path: "main.tex", area: "files", data: Buffer.from("a\r\nb") },
  { path: "chapters/one.tex", area: "staged", data: Buffer.from("one") },
];

describe("createBackup", () => {
  it("writes entries mirroring relative paths", async () => {
    const backupRoot = join(await makeProject({}), "backups");

    const folder = await createBackup(backupRoot, "test", ENTRIES);

    expect(dirname(folder)).toBe(backupRoot);
    expect(basename(folder)).toMatch(/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-test-.{6}$/);
    await expect(readFile(join(folder, "files", "main.tex"), "utf8")).resolves.toBe("a\r\nb");
    await expect(readFile(join(folder, "staged", "chapters", "one.tex"), "utf8")).resolves.toBe(
      "one",
    );
  });

  it("two backups never share a folder", async () => {
    const backupRoot = await makeProject({});

    const first = await createBackup(backupRoot, "test", ENTRIES);
    const second = await createBackup(backupRoot, "test", ENTRIES);

    expect(first).not.toBe(second);
    await expect(readdir(backupRoot)).resolves.toHaveLength(2);
  });

  it("throws when the backup root is a file", async () => {
    const root = await makeProject({ backups: "not a folder" });

    await expect(createBackup(join(root, "backups"), "test", ENTRIES)).rejects.toThrow();
    await expect(readFile(join(root, "backups"), "utf8")).resolves.toBe("not a folder");
  });

  it("refuses an entry that would leave the backup folder", async () => {
    const root = await makeProject({});
    const entry: BackupEntry = { path: "../../escape.tex", area: "files", data: Buffer.from("x") };

    await expect(createBackup(join(root, "backups"), "test", [entry])).rejects.toThrow();
    await expect(readdir(root)).resolves.toEqual(["backups"]);
  });

  it("refuses a label that would leave the backup root", async () => {
    const root = await makeProject({});

    await expect(createBackup(join(root, "backups"), "../../x", ENTRIES)).rejects.toThrow();
    await expect(readdir(root)).resolves.toEqual([]);
  });

  it("fails rather than overwrite when two entries share a path", async () => {
    const backupRoot = await makeProject({});
    const entry: BackupEntry = { path: "main.tex", area: "files", data: Buffer.from("x") };

    await expect(createBackup(backupRoot, "test", [entry, entry])).rejects.toThrow();
  });
});
