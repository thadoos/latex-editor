import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile, readFile, access, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "../test-support";
import { initRepo } from "./merge-fixtures";
import { GitRepository } from "./repository";
import type { GitState } from "../../shared/git";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function configure(cwd: string): void {
  git(cwd, "config", "user.name", "Test User");
  git(cwd, "config", "user.email", "test@example.com");
  git(cwd, "config", "commit.gpgsign", "false");
}

async function makeRepo(files: Record<string, string | Uint8Array> = {}): Promise<string> {
  const root = await makeProject(files);
  initRepo(root);
  configure(root);
  return root;
}

async function statusOf(repo: GitRepository) {
  const state = await repo.state();
  if (state.kind !== "repo") throw new Error(`expected repo, got ${state.kind}`);
  return state.status;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GitRepository", () => {
  it("state is no-repo outside a repository", async () => {
    const root = await makeProject({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    const state: GitState = await repo.state();
    expect(state).toEqual({ kind: "no-repo" });
  });

  it("init creates a repo and state becomes repo with branch", async () => {
    const root = await makeProject({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    expect(await repo.init()).toEqual({ ok: true });
    const status = await statusOf(repo);
    expect(typeof status.branch).toBe("string");
    expect(status.hasCommits).toBe(false);
    expect(status.unstaged).toEqual([{ path: "a.tex", originalPath: null, kind: "untracked" }]);
  });

  it("unborn repo: stage then unstage a new file works and log is empty", async () => {
    const root = await makeRepo({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    expect(await repo.stage(["a.tex"])).toEqual({ ok: true });
    let status = await statusOf(repo);
    expect(status.staged).toEqual([{ path: "a.tex", originalPath: null, kind: "added" }]);
    expect(await repo.unstage(["a.tex"])).toEqual({ ok: true });
    status = await statusOf(repo);
    expect(status.staged).toEqual([]);
    expect(status.unstaged).toEqual([{ path: "a.tex", originalPath: null, kind: "untracked" }]);
    expect(await repo.log({ skip: 0, limit: 10, path: null })).toEqual([]);
    expect(await repo.stageAll()).toEqual({ ok: true });
    expect(await repo.unstageAll()).toEqual({ ok: true });
    expect((await statusOf(repo)).staged).toEqual([]);
  });

  it("stage and unstage a modified file moves it between lists", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    await writeFile(join(root, "a.tex"), "two\n");
    const repo = await GitRepository.open(root);
    let status = await statusOf(repo);
    expect(status.unstaged.map((c) => c.kind)).toEqual(["modified"]);
    expect(status.staged).toEqual([]);
    await repo.stage(["a.tex"]);
    status = await statusOf(repo);
    expect(status.staged.map((c) => c.path)).toEqual(["a.tex"]);
    expect(status.unstaged).toEqual([]);
    await repo.unstage(["a.tex"]);
    status = await statusOf(repo);
    expect(status.staged).toEqual([]);
    expect(status.unstaged.map((c) => c.path)).toEqual(["a.tex"]);
  });

  it("a file modified after staging appears in both lists", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    await writeFile(join(root, "a.tex"), "two\n");
    const repo = await GitRepository.open(root);
    await repo.stage(["a.tex"]);
    await writeFile(join(root, "a.tex"), "three\n");
    const status = await statusOf(repo);
    expect(status.staged.map((c) => c.path)).toEqual(["a.tex"]);
    expect(status.unstaged.map((c) => c.path)).toEqual(["a.tex"]);
  });

  it("discard restores a tracked file and deletes an untracked one", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    await writeFile(join(root, "a.tex"), "changed\n");
    await writeFile(join(root, "new.tex"), "new\n");
    const repo = await GitRepository.open(root);
    expect(await repo.discard(["a.tex", "new.tex"])).toEqual({ ok: true });
    expect(await readFile(join(root, "a.tex"), "utf8")).toBe("one\n");
    expect(await exists(join(root, "new.tex"))).toBe(false);
    const status = await statusOf(repo);
    expect(status.unstaged).toEqual([]);
  });

  it("commit with identity succeeds and appears in log with parents", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    const repo = await GitRepository.open(root);
    await repo.stageAll();
    expect(await repo.commit("first")).toEqual({ ok: true });
    await writeFile(join(root, "a.tex"), "two\n");
    await repo.stageAll();
    expect(await repo.commit("second\n\nbody")).toEqual({ ok: true });
    const commits = await repo.log({ skip: 0, limit: 10, path: null });
    expect(commits.map((c) => c.subject)).toEqual(["second", "first"]);
    expect(commits[0]?.parents).toEqual([commits[1]?.hash]);
    expect(commits[1]?.parents).toEqual([]);
    expect(commits[0]?.authorName).toBe("Test User");
    expect((await statusOf(repo)).hasCommits).toBe(true);
  });

  it("commit without identity returns actionable message", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    const emptyHome = await mkdtemp(join(tmpdir(), "latex-editor-home-"));
    try {
      initRepo(root);
      const repo = await GitRepository.open(root);
      await repo.stageAll();
      vi.stubEnv("HOME", emptyHome);
      vi.stubEnv("GIT_CONFIG_GLOBAL", join(emptyHome, "gitconfig"));
      vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
      vi.stubEnv("GIT_CONFIG_COUNT", "1");
      vi.stubEnv("GIT_CONFIG_KEY_0", "user.useConfigOnly");
      vi.stubEnv("GIT_CONFIG_VALUE_0", "true");
      for (const name of [
        "EMAIL",
        "GIT_AUTHOR_NAME",
        "GIT_AUTHOR_EMAIL",
        "GIT_COMMITTER_NAME",
        "GIT_COMMITTER_EMAIL",
      ]) {
        vi.stubEnv(name, undefined);
      }
      const result = await repo.commit("msg");
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.message).toContain('git config --global user.name "Your Name"');
        expect(result.message).toContain('git config --global user.email "you@example.com"');
      }
    } finally {
      await rm(emptyHome, { recursive: true, force: true });
    }
  });

  it("commit with empty message is rejected", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    const repo = await GitRepository.open(root);
    await repo.stageAll();
    const result = await repo.commit("   \n");
    expect(result.ok).toBe(false);
  });

  it("commit refuses when changes are staged outside the project folder", async () => {
    const root = await makeRepo({ "proj/a.tex": "one\n", "outside.tex": "two\n" });
    const repo = await GitRepository.open(join(root, "proj"));
    git(root, "add", "-A");
    const result = await repo.commit("msg");
    expect(result).toEqual({
      ok: false,
      message: "Changes are staged outside this project folder; unstage them first",
    });
    git(root, "rm", "--cached", "-q", "outside.tex");
    expect(await repo.commit("msg")).toEqual({ ok: true });
  });

  it("state ignores inherited git location environment variables", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    const repo = await GitRepository.open(root);
    vi.stubEnv("GIT_DIR", join(root, "missing-git-dir"));
    vi.stubEnv("GIT_WORK_TREE", join(root, "missing-tree"));
    vi.stubEnv("GIT_INDEX_FILE", join(root, "missing-index"));
    const status = await statusOf(repo);
    expect(status.unstaged.map((c) => c.path)).toEqual(["a.tex"]);
  });

  it("commit with nothing staged is rejected", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    const repo = await GitRepository.open(root);
    expect(await repo.commit("msg")).toEqual({ ok: false, message: "Nothing staged to commit" });
  });

  it("paths with spaces, unicode and a leading dash can be staged", async () => {
    const names = ["my file.tex", "übung ✓.tex", "-dash.tex", "sub dir/-x y.tex"];
    const root = await makeRepo(Object.fromEntries(names.map((name) => [name, "x"])));
    const repo = await GitRepository.open(root);
    expect(await repo.stage(names)).toEqual({ ok: true });
    const status = await statusOf(repo);
    expect(status.staged.map((c) => c.path).sort()).toEqual([...names].sort());
    expect(await repo.unstage(names)).toEqual({ ok: true });
    expect((await statusOf(repo)).staged).toEqual([]);
  });

  it.skipIf(process.platform === "win32")(
    "paths with glob characters are treated literally",
    async () => {
      const root = await makeRepo({ "a.tex": "x", "b.tex": "x", "*.tex": "x" });
      const repo = await GitRepository.open(root);
      await repo.stage(["*.tex"]);
      expect((await statusOf(repo)).staged.map((c) => c.path)).toEqual(["*.tex"]);
    },
  );

  it("nested project: only changes under the project folder are listed with project-relative paths", async () => {
    const root = await makeRepo({ "paper/main.tex": "x", "other/b.tex": "y" });
    const repo = await GitRepository.open(join(root, "paper"));
    const status = await statusOf(repo);
    expect(status.unstaged).toEqual([{ path: "main.tex", originalPath: null, kind: "untracked" }]);
    await repo.stageAll();
    const after = await statusOf(repo);
    expect(after.staged.map((c) => c.path)).toEqual(["main.tex"]);
    expect(git(root, "diff", "--cached", "--name-only").trim()).toBe("paper/main.tex");
  });

  it("diffSides covers working staged, working unstaged, commit and root commit", async () => {
    const root = await makeRepo({ "a.tex": "one\n" });
    const repo = await GitRepository.open(root);
    const untracked = await repo.diffSides({
      kind: "working",
      path: "a.tex",
      originalPath: null,
      staged: false,
    });
    expect(untracked).toEqual({ original: "", modified: "one\n", binary: false, tooLarge: false });
    await repo.stageAll();
    const stagedUnborn = await repo.diffSides({
      kind: "working",
      path: "a.tex",
      originalPath: null,
      staged: true,
    });
    expect(stagedUnborn.original).toBe("");
    expect(stagedUnborn.modified).toBe("one\n");
    await repo.commit("first");
    await writeFile(join(root, "a.tex"), "two\n");
    await repo.stage(["a.tex"]);
    await writeFile(join(root, "a.tex"), "three\n");
    const staged = await repo.diffSides({
      kind: "working",
      path: "a.tex",
      originalPath: null,
      staged: true,
    });
    expect(staged).toMatchObject({ original: "one\n", modified: "two\n" });
    const unstaged = await repo.diffSides({
      kind: "working",
      path: "a.tex",
      originalPath: null,
      staged: false,
    });
    expect(unstaged).toMatchObject({ original: "two\n", modified: "three\n" });
    await repo.stageAll();
    await repo.commit("second");
    const [second, first] = await repo.log({ skip: 0, limit: 10, path: null });
    const secondSides = await repo.diffSides({
      kind: "commit",
      hash: second?.hash ?? "",
      path: "a.tex",
      originalPath: null,
    });
    expect(secondSides).toMatchObject({ original: "one\n", modified: "three\n" });
    const rootSides = await repo.diffSides({
      kind: "commit",
      hash: first?.hash ?? "",
      path: "a.tex",
      originalPath: null,
    });
    expect(rootSides).toMatchObject({ original: "", modified: "one\n" });
  });

  it("diffSides uses the original path for renames", async () => {
    const root = await makeRepo({ "old.tex": "same\n" });
    const repo = await GitRepository.open(root);
    await repo.stageAll();
    await repo.commit("first");
    git(root, "mv", "old.tex", "new.tex");
    const sides = await repo.diffSides({
      kind: "working",
      path: "new.tex",
      originalPath: "old.tex",
      staged: true,
    });
    expect(sides).toMatchObject({ original: "same\n", modified: "same\n" });
  });

  it("binary file diff is flagged binary", async () => {
    const root = await makeRepo({ "img.bin": new Uint8Array([1, 0, 2, 3]) });
    const repo = await GitRepository.open(root);
    const sides = await repo.diffSides({
      kind: "working",
      path: "img.bin",
      originalPath: null,
      staged: false,
    });
    expect(sides).toEqual({ original: "", modified: "", binary: true, tooLarge: false });
  });

  it("very large file diff is flagged too large", async () => {
    const root = await makeRepo({ "big.txt": "a".repeat(2 * 1024 * 1024 + 1) });
    const repo = await GitRepository.open(root);
    const sides = await repo.diffSides({
      kind: "working",
      path: "big.txt",
      originalPath: null,
      staged: false,
    });
    expect(sides).toEqual({ original: "", modified: "", binary: false, tooLarge: true });
  });

  it("commitFiles lists a root commit's files", async () => {
    const root = await makeRepo({ "a.tex": "x", "dir/b.tex": "y" });
    const repo = await GitRepository.open(root);
    await repo.stageAll();
    await repo.commit("first");
    const [commit] = await repo.log({ skip: 0, limit: 1, path: null });
    const files = await repo.commitFiles(commit?.hash ?? "");
    expect(files.map((f) => [f.path, f.kind])).toEqual([
      ["a.tex", "added"],
      ["dir/b.tex", "added"],
    ]);
  });

  it("commitFiles lists the first-parent changes of a merge commit", async () => {
    const root = await makeRepo({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    await repo.stageAll();
    await repo.commit("first");
    const base = git(root, "rev-parse", "--abbrev-ref", "HEAD").trim();
    git(root, "checkout", "-q", "-b", "side");
    await mkdir(join(root, "dir"), { recursive: true });
    await writeFile(join(root, "dir/s.tex"), "s");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "side");
    git(root, "checkout", "-q", base);
    await writeFile(join(root, "m.tex"), "m");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "main");
    git(root, "merge", "-q", "--no-ff", "-m", "merge", "side");
    const [merge] = await repo.log({ skip: 0, limit: 1, path: null });
    expect(merge?.parents).toHaveLength(2);
    const files = await repo.commitFiles(merge?.hash ?? "");
    expect(files.map((f) => f.path)).toEqual(["dir/s.tex"]);
  });

  it("log filters by path", async () => {
    const root = await makeRepo({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    await repo.stageAll();
    await repo.commit("add a");
    await writeFile(join(root, "b.tex"), "y");
    await repo.stageAll();
    await repo.commit("add b");
    const forA = await repo.log({ skip: 0, limit: 10, path: "a.tex" });
    expect(forA.map((c) => c.subject)).toEqual(["add a"]);
    const paged = await repo.log({ skip: 1, limit: 1, path: null });
    expect(paged.map((c) => c.subject)).toEqual(["add a"]);
  });
  describe("path and hash confinement", () => {
    async function setup() {
      const parent = await mkdtemp(join(tmpdir(), "confine-"));
      const root = join(parent, "project");
      await mkdir(root);
      initRepo(root);
      configure(root);
      await writeFile(join(root, "a.tex"), "one\n");
      await writeFile(join(parent, "outside"), "secret\n");
      const repo = await GitRepository.open(root);
      await repo.stageAll();
      await repo.commit("first");
      const [commit] = await repo.log({ skip: 0, limit: 1, path: null });
      return { parent, root, repo, hash: commit?.hash ?? "" };
    }

    const badPaths = (parent: string) => ["../outside", join(parent, "outside"), "", "a\0b"];

    it("action methods reject bad paths and leave outside files alone", async () => {
      const { parent, repo } = await setup();
      for (const path of badPaths(parent)) {
        for (const result of [
          await repo.stage([path]),
          await repo.unstage([path]),
          await repo.discard([path]),
        ]) {
          expect(result.ok).toBe(false);
        }
      }
      expect(await readFile(join(parent, "outside"), "utf8")).toBe("secret\n");
    });

    it("log rejects bad paths", async () => {
      const { parent, repo } = await setup();
      for (const path of badPaths(parent)) {
        await expect(repo.log({ skip: 0, limit: 5, path })).rejects.toThrow();
      }
    });

    it("diffSides rejects bad paths for working and commit targets", async () => {
      const { parent, repo, hash } = await setup();
      for (const path of badPaths(parent)) {
        for (const staged of [true, false]) {
          await expect(
            repo.diffSides({ kind: "working", path, originalPath: null, staged }),
          ).rejects.toThrow();
          await expect(
            repo.diffSides({ kind: "working", path: "a.tex", originalPath: path, staged }),
          ).rejects.toThrow();
        }
        await expect(
          repo.diffSides({ kind: "commit", hash, path, originalPath: null }),
        ).rejects.toThrow();
        await expect(
          repo.diffSides({ kind: "commit", hash, path: "a.tex", originalPath: path }),
        ).rejects.toThrow();
      }
    });

    it("rejects hashes that are not hex", async () => {
      const { root, repo } = await setup();
      for (const hash of ["--output=x", "HEAD", "abc", "zzzz1234"]) {
        await expect(repo.commitFiles(hash)).rejects.toThrow();
        await expect(
          repo.diffSides({ kind: "commit", hash, path: "a.tex", originalPath: null }),
        ).rejects.toThrow();
      }
      expect(await exists(join(root, "x"))).toBe(false);
      expect(await exists(join(root, "--output=x"))).toBe(false);
    });

    it("still accepts nested relative paths that stay inside", async () => {
      const { root, repo } = await setup();
      await mkdir(join(root, "sub"));
      await writeFile(join(root, "sub", "b.tex"), "b");
      expect(await repo.stage(["sub/../sub/b.tex"])).toEqual({ ok: true });
    });
  });
});
