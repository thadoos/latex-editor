import { readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "../test-support";
import { ProjectSession } from "./session";

const SETTLE_MS = 600;

const sessions: ProjectSession[] = [];

afterEach(() => {
  for (const session of sessions.splice(0)) {
    session.close();
  }
});

async function openProject(files: Record<string, string>) {
  const root = await makeProject(files);
  await delay(SETTLE_MS);
  const events = {
    compileState: vi.fn(),
    treeChanged: vi.fn(),
    fileChanged: vi.fn(),
    sourcesChanged: vi.fn(),
    nameChanged: vi.fn(),
  };
  const session = await ProjectSession.open(root, () => Promise.resolve(null), events);
  sessions.push(session);
  await delay(SETTLE_MS);
  events.sourcesChanged.mockClear();
  return { root, session, events };
}

async function externalWrite(root: string, path: string, content: string): Promise<void> {
  await writeFile(join(root, path), content);
  await delay(SETTLE_MS);
}

describe("ProjectSession external changes", () => {
  it("reports a change to a file the app never opened", async () => {
    const { root, events } = await openProject({ "chapters/one.tex": "one" });

    await externalWrite(root, "chapters/one.tex", "two");

    expect(events.sourcesChanged).toHaveBeenCalled();
    expect(events.fileChanged).not.toHaveBeenCalled();
  });

  it("stays quiet about the app's own saves", async () => {
    const { session, events } = await openProject({ "chapters/one.tex": "one" });
    await session.readFile("chapters/one.tex");

    await session.writeFile("chapters/one.tex", "two", "one");
    await delay(SETTLE_MS);

    expect(events.sourcesChanged).not.toHaveBeenCalled();
  });

  it("reports an opened file that is changed and then reverted", async () => {
    const { root, session, events } = await openProject({ "main.tex": "one" });
    await session.readFile("main.tex");

    await externalWrite(root, "main.tex", "two");
    events.sourcesChanged.mockClear();
    await externalWrite(root, "main.tex", "one");

    expect(events.sourcesChanged).toHaveBeenCalled();
  });
});

describe("ProjectSession name", () => {
  it("info uses the custom name", async () => {
    const { session } = await openProject({ ".latexapp.json": '{"name":"Thesis"}' });

    expect(session.info().name).toBe("Thesis");
  });

  it("rename updates info and emits nameChanged once", async () => {
    const { session, events } = await openProject({ "main.tex": "one" });

    await session.rename("Thesis");
    await delay(SETTLE_MS);

    expect(session.info().name).toBe("Thesis");
    expect(events.nameChanged).toHaveBeenCalledExactlyOnceWith("Thesis");
  });

  it("an external name edit emits nameChanged but not sourcesChanged", async () => {
    const { root, events } = await openProject({ ".latexapp.json": '{"name":"Old"}' });

    await externalWrite(root, ".latexapp.json", '{"name":"New"}');

    expect(events.nameChanged).toHaveBeenCalledExactlyOnceWith("New");
    expect(events.sourcesChanged).not.toHaveBeenCalled();
  });

  it("an external engine edit still emits sourcesChanged", async () => {
    const { root, events } = await openProject({ ".latexapp.json": '{"engine":"pdflatex"}' });

    await externalWrite(root, ".latexapp.json", '{"engine":"xelatex"}');

    expect(events.sourcesChanged).toHaveBeenCalled();
  });
});

describe("ProjectSession saving", () => {
  it("saves when the disk still matches what the editor loaded", async () => {
    const { root, session } = await openProject({ "main.tex": "one" });

    await expect(session.writeFile("main.tex", "two", "one")).resolves.toBe("saved");
    await expect(readFile(join(root, "main.tex"), "utf8")).resolves.toBe("two");
  });

  it("refuses to overwrite a file that changed on disk", async () => {
    const { root, session } = await openProject({ "main.tex": "one" });
    await writeFile(join(root, "main.tex"), "external");

    await expect(session.writeFile("main.tex", "two", "one")).resolves.toBe("conflict");
    await expect(readFile(join(root, "main.tex"), "utf8")).resolves.toBe("external");
  });

  it("refuses to recreate a file that was deleted on disk", async () => {
    const { root, session } = await openProject({ "main.tex": "one" });
    await rm(join(root, "main.tex"));

    await expect(session.writeFile("main.tex", "two", "one")).resolves.toBe("conflict");
  });

  it("overwrites when no base text is given", async () => {
    const { root, session } = await openProject({ "main.tex": "external" });

    await expect(session.writeFile("main.tex", "two", null)).resolves.toBe("saved");
    await expect(readFile(join(root, "main.tex"), "utf8")).resolves.toBe("two");
  });

  it("keeps the line endings currently on disk", async () => {
    const { root, session } = await openProject({ "main.tex": "a\nb" });
    await session.readFile("main.tex");
    await writeFile(join(root, "main.tex"), "a\r\nb");

    await session.writeFile("main.tex", "a\nc", "a\nb");

    await expect(readFile(join(root, "main.tex"), "utf8")).resolves.toBe("a\r\nc");
  });
});

describe("ProjectSession hidden files", () => {
  const names = (tree: readonly { readonly name: string }[]) => tree.map((node) => node.name);

  it("shows dotfiles by default and refreshes the tree when they are hidden and shown again", async () => {
    const { session, events } = await openProject({ "main.tex": "", ".gitignore": "" });

    expect(names(session.info().tree)).toEqual([".gitignore", "main.tex"]);

    session.setShowHiddenFiles(false);
    expect(names(session.info().tree)).toEqual(["main.tex"]);
    expect(events.treeChanged).toHaveBeenLastCalledWith([
      expect.objectContaining({ name: "main.tex" }),
    ]);

    session.setShowHiddenFiles(true);
    expect(names(session.info().tree)).toEqual([".gitignore", "main.tex"]);
  });
});

describe("ProjectSession backups", () => {
  it("backupFile copies the disk bytes, CRLF included, and returns decoded text", async () => {
    const { root, session } = await openProject({ "chapters/one.tex": "a\r\nb\r\n" });
    const backupRoot = join(root, "..", `${basename(root)}-backups`);

    try {
      await expect(session.backupFile("chapters/one.tex", backupRoot)).resolves.toBe("a\nb\n");

      const [folder = ""] = await readdir(backupRoot);
      await expect(
        readFile(join(backupRoot, folder, "files", "chapters", "one.tex"), "utf8"),
      ).resolves.toBe("a\r\nb\r\n");
    } finally {
      await rm(backupRoot, { recursive: true, force: true });
    }
  });

  it("backupFile returns null for a missing file", async () => {
    const { root, session } = await openProject({});

    await expect(session.backupFile("gone.tex", join(root, "backups"))).resolves.toBeNull();
    await expect(readdir(root)).resolves.toEqual([]);
  });
});

describe("ProjectSession images", () => {
  it("reads project images", async () => {
    const { session } = await openProject({ "a.png": "png" });

    await expect(session.readImageFile("a.png")).resolves.toEqual(new TextEncoder().encode("png"));
  });

  it("refuses other files and paths outside the project", async () => {
    const outside = await makeProject({ "secret.png": "secret" });
    const { root, session } = await openProject({ "main.tex": "x" });
    await symlink(join(outside, "secret.png"), join(root, "link.png"));

    await expect(session.readImageFile("main.tex")).rejects.toThrow(/not an image/);
    await expect(session.readImageFile("../x.png")).rejects.toThrow(/escapes/);
    await expect(session.readImageFile("link.png")).rejects.toThrow(/outside/);
  });

  it("refuses an image over 20 MB", async () => {
    const { root, session } = await openProject({ "main.tex": "x" });
    await writeFile(join(root, "big.png"), Buffer.alloc(20 * 1024 * 1024 + 1));

    await expect(session.readImageFile("big.png")).rejects.toThrow(/too large/);
  });
});
