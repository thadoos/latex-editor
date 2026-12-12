import { execFileSync } from "node:child_process";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { makeProject } from "../test-support";
import { watchGitMetadata } from "./git-watcher";
import { GitService } from "./git-service";
import { git, makeMergeRepo, startMerge } from "./merge-fixtures";
import { GitRepository } from "./repository";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function drainEvents(onChange: Mock): Promise<void> {
  let previous = -1;
  while (onChange.mock.calls.length !== previous) {
    previous = onChange.mock.calls.length;
    await sleep(150);
  }
  onChange.mockClear();
}

async function makeService(notify: () => void, debounceMs = 20) {
  const root = await makeProject({ "a.tex": "one\n" });
  execFileSync("git", ["init", "-q"], { cwd: root });
  const service = new GitService(await GitRepository.open(root), notify, debounceMs);
  return { root, service };
}

async function expectMergeHeadEvent(projectRoot: string, mergeRoot: string): Promise<void> {
  const repository = await GitRepository.open(projectRoot);
  const onChange = vi.fn();
  const watcher = watchGitMetadata(await repository.metadataDirs(), onChange, 30);
  await drainEvents(onChange);
  startMerge(mergeRoot);
  await vi.waitFor(() => {
    expect(onChange).toHaveBeenCalled();
  });
  watcher.close();
}

async function makeConflictRepo(): Promise<string> {
  return makeMergeRepo(
    { "paper/a.tex": "base\n" },
    { "paper/a.tex": "ours\n" },
    { "paper/a.tex": "theirs\n" },
    "paper",
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("GitService", () => {
  it("notify fires once after a burst of refresh calls", async () => {
    const notify = vi.fn();
    const { service } = await makeService(notify);
    service.refresh();
    service.refresh();
    service.refresh();
    expect(notify).not.toHaveBeenCalled();
    await sleep(80);
    expect(notify).toHaveBeenCalledTimes(1);
    service.close();
  });

  it("a mutating call triggers notify", async () => {
    const notify = vi.fn();
    const { service } = await makeService(notify);
    expect(await service.stage(["a.tex"])).toEqual({ ok: true });
    await sleep(80);
    expect(notify).toHaveBeenCalledTimes(1);
    service.close();
  });

  it("branch, remote and sync mutations trigger notify and listings do not", async () => {
    const notify = vi.fn();
    const { service } = await makeService(notify);
    expect((await service.createBranch("feature/x")).ok).toBe(true);
    expect((await service.addRemote("origin", "/nonexistent.git")).ok).toBe(true);
    expect((await service.fetch()).ok).toBe(false);
    await sleep(80);
    expect(notify).toHaveBeenCalled();
    notify.mockClear();
    expect((await service.branches()).current).toBe("feature/x");
    expect(await service.remotes()).toEqual([{ name: "origin", url: "/nonexistent.git" }]);
    expect(await service.lineChanges("a.tex")).toEqual([
      { kind: "added", startLine: 1, endLine: 1 },
    ]);
    await sleep(80);
    expect(notify).not.toHaveBeenCalled();
    service.close();
  });

  it("close cancels a pending notify", async () => {
    const notify = vi.fn();
    const { service } = await makeService(notify);
    service.refresh();
    service.close();
    await sleep(80);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("watchGitMetadata", () => {
  it("fires when .git/index changes and not for objects or lock files", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    execFileSync("git", ["init", "-q"], { cwd: root });
    const onChange = vi.fn();
    const watcher = watchGitMetadata([join(root, ".git")], onChange, 30);
    await drainEvents(onChange);
    await mkdir(join(root, ".git", "objects", "zz"), { recursive: true });
    await writeFile(join(root, ".git", "objects", "zz", "blob"), "x");
    await writeFile(join(root, ".git", "index.lock"), "x");
    await sleep(200);
    expect(onChange).not.toHaveBeenCalled();
    await writeFile(join(root, ".git", "index"), "x");
    await sleep(300);
    expect(onChange).toHaveBeenCalled();
    watcher.close();
  });

  it("treats MERGE_HEAD on its own as a change", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    execFileSync("git", ["init", "-q"], { cwd: root });
    const onChange = vi.fn();
    const watcher = watchGitMetadata([join(root, ".git")], onChange, 30);
    await drainEvents(onChange);
    await writeFile(join(root, ".git", "MERGE_HEAD"), "x");
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });
    watcher.close();
  });

  it("is a no-op without a .git folder", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    const watcher = watchGitMetadata([join(root, ".git")], vi.fn(), 10);
    expect(() => {
      watcher.close();
    }).not.toThrow();
  });

  it("fires on MERGE_HEAD for a project in a subfolder", async () => {
    const root = await makeConflictRepo();
    await expectMergeHeadEvent(join(root, "paper"), root);
  });

  it("fires on MERGE_HEAD in a linked worktree", async () => {
    const root = await makeConflictRepo();
    const linked = join(await makeProject({}), "linked");
    git(root, "switch", "-q", "--detach");
    git(root, "worktree", "add", "-q", linked, "main");
    await expectMergeHeadEvent(linked, linked);
  });
});

describe("GitService project binding", () => {
  it("refuses to merge or push for a project it does not serve", async () => {
    const { service, root } = await makeService(() => undefined);
    expect(await service.merge("/elsewhere")).toEqual({
      kind: "failed",
      message: "The project changed, so nothing was merged.",
    });
    expect(await service.push("/elsewhere")).toEqual({
      ok: false,
      message: "The project changed, so nothing was pushed.",
    });
    expect(await service.push(root)).toEqual({
      ok: false,
      message: "Make a first commit before syncing.",
    });
    service.close();
  });
});
