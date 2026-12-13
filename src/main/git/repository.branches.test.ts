import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import { cloneRepo, initRepo } from "./merge-fixtures";
import { GitRepository } from "./repository";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function configure(cwd: string): void {
  git(cwd, "config", "user.name", "Test User");
  git(cwd, "config", "user.email", "test@example.com");
  git(cwd, "config", "commit.gpgsign", "false");
}

function commitAll(cwd: string, message: string): void {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
}

async function makeRepo(files: Record<string, string | Uint8Array> = {}): Promise<string> {
  const root = await makeProject(files);
  initRepo(root, "-b", "main");
  configure(root);
  return root;
}

async function makeCommitted(files: Record<string, string | Uint8Array>): Promise<string> {
  const root = await makeRepo(files);
  commitAll(root, "first");
  return root;
}

async function statusOf(repo: GitRepository) {
  const state = await repo.state();
  if (state.kind !== "repo") throw new Error(`expected repo, got ${state.kind}`);
  return state.status;
}

async function makeConnected() {
  const bare = await makeProject({});
  git(bare, "init", "--bare", "-q", "-b", "main");
  const work = await makeCommitted({ "a.tex": "one\n" });
  git(work, "remote", "add", "origin", bare);
  git(work, "push", "-q", "-u", "origin", "main");
  const other = await makeProject({});
  cloneRepo(other, bare);
  configure(other);
  return { bare, work, other };
}

describe("GitRepository branches", () => {
  it("lists local and remote branches and the current one", async () => {
    const { work, other } = await makeConnected();
    git(work, "branch", "topic");
    git(other, "switch", "-q", "-c", "remote-only");
    git(other, "push", "-q", "origin", "remote-only");
    git(work, "fetch", "-q");
    const repo = await GitRepository.open(work);
    expect(await repo.branches()).toEqual({
      current: "main",
      local: ["main", "topic"],
      remote: ["origin/main", "origin/remote-only"],
    });
  });

  it("excludes the remote HEAD alias", async () => {
    const { other } = await makeConnected();
    const repo = await GitRepository.open(other);
    const branches = await repo.branches();
    expect(branches.remote).toEqual(["origin/main"]);
  });

  it("reports the branch name of an unborn repo and null when detached", async () => {
    const unborn = await makeRepo();
    expect(await (await GitRepository.open(unborn)).branches()).toEqual({
      current: "main",
      local: [],
      remote: [],
    });
    const detached = await makeCommitted({ "a.tex": "x" });
    git(detached, "checkout", "-q", "--detach");
    expect((await (await GitRepository.open(detached)).branches()).current).toBeNull();
  });

  it("createBranch then switchBranch round trip", async () => {
    const root = await makeCommitted({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    expect(await repo.createBranch("topic")).toEqual({ ok: true });
    expect((await repo.branches()).current).toBe("topic");
    expect(await repo.switchBranch("main")).toEqual({ ok: true });
    expect((await repo.branches()).current).toBe("main");
    expect(await repo.switchBranch("topic")).toEqual({ ok: true });
    expect((await statusOf(repo)).branch).toBe("topic");
  });

  it("createBranch works in an unborn repo", async () => {
    const root = await makeRepo();
    const repo = await GitRepository.open(root);
    expect(await repo.createBranch("draft")).toEqual({ ok: true });
    expect((await repo.branches()).current).toBe("draft");
  });

  it("branch with slash and unicode works", async () => {
    const root = await makeCommitted({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    expect(await repo.createBranch("feature/fig-é")).toEqual({ ok: true });
    expect(await repo.switchBranch("main")).toEqual({ ok: true });
    expect(await repo.switchBranch("feature/fig-é")).toEqual({ ok: true });
    const branches = await repo.branches();
    expect(branches.current).toBe("feature/fig-é");
    expect(branches.local).toEqual(["feature/fig-é", "main"]);
  });

  it("remote-only branch creates a tracking branch", async () => {
    const { work, other } = await makeConnected();
    git(other, "switch", "-q", "-c", "feature/x");
    await writeFile(join(other, "x.tex"), "x\n");
    commitAll(other, "x");
    git(other, "push", "-q", "origin", "feature/x");
    const repo = await GitRepository.open(work);
    expect(await repo.fetch()).toEqual({ ok: true });
    expect(await repo.switchBranch("origin/feature/x")).toEqual({ ok: true });
    const status = await statusOf(repo);
    expect(status.branch).toBe("feature/x");
    expect(status.upstream).toBe("origin/feature/x");
    expect((await repo.branches()).local).toContain("feature/x");
  });

  it("remote-only branch given by its short name tracks the remote", async () => {
    const { work, other } = await makeConnected();
    git(other, "switch", "-q", "-c", "short");
    git(other, "push", "-q", "origin", "short");
    git(work, "fetch", "-q");
    const repo = await GitRepository.open(work);
    expect(await repo.switchBranch("short")).toEqual({ ok: true });
    expect((await statusOf(repo)).upstream).toBe("origin/short");
  });

  it.each(["-x", "a b", "a..b", "", "@{-1}", "--detach", "x\0y"])(
    "invalid name %j is rejected",
    async (name) => {
      const root = await makeCommitted({ "a.tex": "x" });
      git(root, "branch", "other");
      git(root, "switch", "-q", "other");
      const repo = await GitRepository.open(root);
      const created = await repo.createBranch(name);
      const switched = await repo.switchBranch(name);
      expect(created.ok).toBe(false);
      expect(switched.ok).toBe(false);
      expect(await repo.branches()).toEqual({
        current: "other",
        local: ["main", "other"],
        remote: [],
      });
    },
  );

  it("switch refuses with git's message when changes would be overwritten", async () => {
    const root = await makeCommitted({ "a.tex": "one\n" });
    git(root, "switch", "-q", "-c", "topic");
    await writeFile(join(root, "a.tex"), "two\n");
    commitAll(root, "two");
    git(root, "switch", "-q", "main");
    await writeFile(join(root, "a.tex"), "dirty\n");
    const repo = await GitRepository.open(root);
    const result = await repo.switchBranch("topic");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("would be overwritten");
    expect((await repo.branches()).current).toBe("main");
  });

  it("createBranch rejects an existing name with git's message", async () => {
    const root = await makeCommitted({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    const result = await repo.createBranch("main");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("already exists");
  });
});

describe("GitRepository remotes", () => {
  it("lists name and url once per remote", async () => {
    const root = await makeCommitted({ "a.tex": "x" });
    git(root, "remote", "add", "origin", "https://example.com/a.git");
    git(root, "remote", "add", "backup", "git@example.com:a/b.git");
    git(root, "remote", "set-url", "--push", "backup", "git@example.com:a/push.git");
    const repo = await GitRepository.open(root);
    expect(await repo.remotes()).toEqual([
      { name: "backup", url: "git@example.com:a/b.git" },
      { name: "origin", url: "https://example.com/a.git" },
    ]);
  });

  it("addRemote adds a valid remote", async () => {
    const root = await makeCommitted({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    expect(await repo.addRemote("origin", "https://github.com/a/b.git")).toEqual({ ok: true });
    expect(await repo.remotes()).toEqual([{ name: "origin", url: "https://github.com/a/b.git" }]);
  });

  it("addRemote rejects duplicates with git's message", async () => {
    const root = await makeCommitted({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    await repo.addRemote("origin", "https://github.com/a/b.git");
    const result = await repo.addRemote("origin", "https://github.com/a/c.git");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("already exists");
    expect(await repo.remotes()).toEqual([{ name: "origin", url: "https://github.com/a/b.git" }]);
  });

  it.each([
    ["origin", "--upload-pack=sh"],
    ["origin", "ext::sh -c id"],
    ["origin", "EXT::sh"],
    ["origin", "fd::3"],
    ["origin", "a b"],
    ["origin", ""],
    ["-x", "https://github.com/a/b.git"],
    ["a b", "https://github.com/a/b.git"],
    ["", "https://github.com/a/b.git"],
  ])("addRemote rejects %j %j", async (name, url) => {
    const root = await makeCommitted({ "a.tex": "x" });
    const repo = await GitRepository.open(root);
    expect((await repo.addRemote(name, url)).ok).toBe(false);
    expect(await repo.remotes()).toEqual([]);
  });
});

describe("GitRepository lineChanges", () => {
  it("reports modified, added and deleted lines against HEAD", async () => {
    const root = await makeCommitted({ "a.tex": "1\n2\n3\n4\n5\n" });
    await writeFile(join(root, "a.tex"), "1\nTWO\n3\n5\n6\n");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("a.tex")).toEqual([
      { kind: "modified", startLine: 2, endLine: 2 },
      { kind: "deleted", startLine: 4, endLine: 4 },
      { kind: "added", startLine: 5, endLine: 5 },
    ]);
  });

  it("includes staged changes", async () => {
    const root = await makeCommitted({ "a.tex": "1\n2\n" });
    await writeFile(join(root, "a.tex"), "1\n2\n3\n");
    git(root, "add", "a.tex");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("a.tex")).toEqual([{ kind: "added", startLine: 3, endLine: 3 }]);
  });

  it("reports a marker when all lines were deleted", async () => {
    const root = await makeCommitted({ "a.tex": "a\nb\n" });
    await writeFile(join(root, "a.tex"), "");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("a.tex")).toEqual([
      { kind: "deleted", startLine: 1, endLine: 1 },
    ]);
  });

  it("reports all lines added for an untracked file and none when it is empty", async () => {
    const root = await makeCommitted({ "a.tex": "x\n", "empty.tex": "" });
    await writeFile(join(root, "new.tex"), "x\ny\n");
    await writeFile(join(root, "blank.tex"), "");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("new.tex")).toEqual([
      { kind: "added", startLine: 1, endLine: 2 },
    ]);
    expect(await repo.lineChanges("blank.tex")).toEqual([]);
  });

  it("reports all lines added in an unborn repo, staged or not", async () => {
    const root = await makeRepo({ "a.tex": "1\n2\n3", "b.tex": "1\n" });
    git(root, "add", "a.tex");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("a.tex")).toEqual([{ kind: "added", startLine: 1, endLine: 3 }]);
    expect(await repo.lineChanges("b.tex")).toEqual([{ kind: "added", startLine: 1, endLine: 1 }]);
  });

  it("returns nothing for ignored, missing, binary and directory paths", async () => {
    const root = await makeCommitted({
      ".gitignore": "ignored.txt\n",
      "bin.dat": new Uint8Array([0, 1, 2]),
      "sub/a.tex": "x\n",
    });
    await writeFile(join(root, "ignored.txt"), "x\n");
    await writeFile(join(root, "bin.dat"), new Uint8Array([0, 9, 9, 9]));
    await writeFile(join(root, "new.bin"), new Uint8Array([0, 1]));
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("ignored.txt")).toEqual([]);
    expect(await repo.lineChanges("missing.tex")).toEqual([]);
    expect(await repo.lineChanges("bin.dat")).toEqual([]);
    expect(await repo.lineChanges("new.bin")).toEqual([]);
    expect(await repo.lineChanges("sub")).toEqual([]);
  });

  it("returns nothing for a file deleted from the working tree", async () => {
    const root = await makeCommitted({ "a.tex": "x\n" });
    git(root, "rm", "-q", "-f", "a.tex");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("a.tex")).toEqual([]);
  });

  it("returns nothing outside a repository", async () => {
    const root = await makeProject({ "a.tex": "x\n" });
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("a.tex")).toEqual([]);
  });

  it("rejects paths outside the project", async () => {
    const root = await makeCommitted({ "a.tex": "x\n" });
    const repo = await GitRepository.open(root);
    await expect(repo.lineChanges("../outside")).rejects.toThrow();
    await expect(repo.lineChanges("/etc/passwd")).rejects.toThrow();
  });

  it("handles CRLF files without a trailing newline", async () => {
    const root = await makeCommitted({ "a.tex": "a\r\nb\r\nc" });
    await writeFile(join(root, "a.tex"), "a\r\nb\r\nd");
    await writeFile(join(root, "new.tex"), "a\r\nb");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("a.tex")).toEqual([
      { kind: "modified", startLine: 3, endLine: 3 },
    ]);
    expect(await repo.lineChanges("new.tex")).toEqual([
      { kind: "added", startLine: 1, endLine: 2 },
    ]);
  });

  it("works for files in subdirectories", async () => {
    const root = await makeCommitted({ "sub/a.tex": "1\n2\n" });
    await mkdir(join(root, "sub"), { recursive: true });
    await writeFile(join(root, "sub/a.tex"), "1\nX\n");
    const repo = await GitRepository.open(root);
    expect(await repo.lineChanges("sub/a.tex")).toEqual([
      { kind: "modified", startLine: 2, endLine: 2 },
    ]);
  });
});
