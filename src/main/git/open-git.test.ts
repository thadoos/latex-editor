import { execFileSync } from "node:child_process";
import { access, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILD_DIR_NAME } from "../project/ignore";
import { makeProject } from "../test-support";
import { git, makeMergeRepo } from "./merge-fixtures";
import { openGit } from "./open-git";
import { GitRepository } from "./repository";

const EXCLUDE_LINE = `${BUILD_DIR_NAME}/`;

afterEach(() => {
  vi.restoreAllMocks();
});

async function makeRepo(): Promise<string> {
  const root = await makeProject({ "a.tex": "one\n" });
  git(root, "init", "-q");
  return root;
}

function excludePath(root: string): string {
  return join(root, ".git", "info", "exclude");
}

async function excludeLines(root: string): Promise<string[]> {
  return (await readFile(excludePath(root), "utf8")).split(/\r?\n/);
}

async function openAndClose(root: string): Promise<void> {
  const handle = await openGit(root, vi.fn());
  handle.close();
}

async function writeBuildLog(folder: string): Promise<void> {
  const target = join(folder, BUILD_DIR_NAME, "main.log");
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, "log\n");
}

function status(cwd: string): string {
  return git(cwd, "status", "--porcelain", "--untracked-files=all");
}

describe("openGit", () => {
  it("stays usable when the metadata folders cannot be read", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    execFileSync("git", ["init", "-q"], { cwd: root });
    vi.spyOn(GitRepository.prototype, "metadataDirs").mockRejectedValue(new Error("boom"));
    const git = await openGit(root, vi.fn());
    expect((await git.service.state()).kind).toBe("repo");
    await expect(git.watch()).resolves.toBeUndefined();
    git.close();
  });
});

describe("build folder exclude", () => {
  it("hides the build folder of an existing repository", async () => {
    const root = await makeRepo();
    await openAndClose(root);
    await writeBuildLog(root);
    expect(await excludeLines(root)).toContain(EXCLUDE_LINE);
    expect(status(root)).not.toContain(BUILD_DIR_NAME);
  });

  it("hides the build folder of a project in a subfolder of a repository", async () => {
    const root = await makeRepo();
    const sub = join(root, "sub");
    await mkdir(sub);
    await openAndClose(sub);
    await writeBuildLog(sub);
    expect(status(root)).not.toContain(BUILD_DIR_NAME);
  });

  it("hides the build folder of a linked worktree", async () => {
    const root = await makeMergeRepo({ "a.tex": "one\n" }, {}, {});
    const tree = join(await makeProject({}), "tree");
    git(root, "worktree", "add", "-q", tree, "other");
    await openAndClose(tree);
    await writeBuildLog(tree);
    expect(status(tree)).not.toContain(BUILD_DIR_NAME);
  });

  it("writes the exclude line when initializing a plain folder", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    const handle = await openGit(root, vi.fn());
    const result = await handle.service.init();
    handle.close();
    expect(result).toEqual({ ok: true });
    expect(await excludeLines(root)).toContain(EXCLUDE_LINE);
  });

  it("keeps existing exclude content that has no trailing newline", async () => {
    const root = await makeRepo();
    await mkdir(dirname(excludePath(root)), { recursive: true });
    await writeFile(excludePath(root), "*.aux");
    await openAndClose(root);
    const lines = await excludeLines(root);
    expect(lines).toContain("*.aux");
    expect(lines).toContain(EXCLUDE_LINE);
  });

  it("adds the exclude line only once when opened twice", async () => {
    const root = await makeRepo();
    await openAndClose(root);
    await openAndClose(root);
    const matches = (await excludeLines(root)).filter((line) => line === EXCLUDE_LINE);
    expect(matches).toHaveLength(1);
  });

  it("creates a missing info directory", async () => {
    const root = await makeRepo();
    await rm(dirname(excludePath(root)), { recursive: true, force: true });
    await openAndClose(root);
    expect(await excludeLines(root)).toContain(EXCLUDE_LINE);
  });

  it("leaves the target of a symlinked exclude file unchanged", async () => {
    const root = await makeRepo();
    const target = join(await makeProject({ shared: "*.aux\n" }), "shared");
    await mkdir(dirname(excludePath(root)), { recursive: true });
    await rm(excludePath(root), { force: true });
    await symlink(target, excludePath(root));
    const handle = await openGit(root, vi.fn());
    handle.close();
    expect(await readFile(target, "utf8")).toBe("*.aux\n");
  });

  it("creates no repository when the folder is not one", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    await openAndClose(root);
    await expect(access(join(root, ".git"))).rejects.toThrow();
  });
});
