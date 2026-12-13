import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GitActionResult, GitChange } from "../../shared/git";
import { makeProject } from "../test-support";
import { cloneRepo, EVERY_KIND, git, initRepo, makeMergeRepo, startMerge } from "./merge-fixtures";
import { GitRepository } from "./repository";

async function statusOf(root: string) {
  const state = await (await GitRepository.open(root)).state();
  if (state.kind !== "repo") throw new Error(`expected repo, got ${state.kind}`);
  return state.status;
}

async function conflictsOf(root: string) {
  const { unstaged } = await statusOf(root);
  return Object.fromEntries(
    unstaged
      .filter((change: GitChange) => change.kind === "conflicted")
      .map((change) => [change.path, change.conflict]),
  );
}

async function mergeEveryKind(): Promise<string> {
  const root = await makeMergeRepo(EVERY_KIND.base, EVERY_KIND.ours, EVERY_KIND.theirs);
  startMerge(root);
  return root;
}

function setUnmerged(root: string, path: string, mode: string, object: string): void {
  const input = [1, 2, 3].map((stage) => `${mode} ${object} ${String(stage)}\t${path}\n`).join("");
  execFileSync("git", ["update-index", "--index-info"], { cwd: root, input });
}

const MERGING = "A merge is in progress. Finish or abort it first.";
const MARKED = "<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> other\n";

async function mergeOneConflict(folder?: string): Promise<string> {
  const prefix = folder === undefined ? "" : `${folder}/`;
  const root = await makeMergeRepo(
    { [`${prefix}a.tex`]: "base\n", [`${prefix}clean.tex`]: "base\n" },
    { [`${prefix}a.tex`]: "ours\n" },
    { [`${prefix}a.tex`]: "theirs\n", [`${prefix}clean.tex`]: "theirs\n" },
    folder,
  );
  startMerge(root);
  return root;
}

async function popConflict(): Promise<string> {
  const root = await makeMergeRepo({ "a.tex": "base\n" }, {}, {});
  await writeFile(join(root, "a.tex"), "stashed\n");
  git(root, "stash", "-q");
  await writeFile(join(root, "a.tex"), "committed\n");
  git(root, "commit", "-q", "-a", "-m", "next");
  expect(() => git(root, "stash", "pop")).toThrow();
  return root;
}

async function worktree(root: string, folder = ""): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
    if (path === ".git") continue;
    if (entry.isDirectory()) Object.assign(files, await worktree(root, path));
    else files[path] = (await readFile(join(root, path))).toString("base64");
  }
  return files;
}

async function snapshot(root: string) {
  return {
    index: git(root, "ls-files", "-s"),
    refs: git(root, "for-each-ref"),
    head: git(root, "rev-parse", "HEAD"),
    merging: existsSync(join(root, ".git", "MERGE_HEAD")),
    files: await worktree(root),
  };
}

async function expectRefused(
  root: string,
  action: (repo: GitRepository) => Promise<GitActionResult>,
  message: string,
  project = root,
): Promise<void> {
  const before = await snapshot(root);
  expect(await action(await GitRepository.open(project))).toEqual({ ok: false, message });
  expect(await snapshot(root)).toEqual(before);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GitRepository merge state", () => {
  it("reports every conflict kind", async () => {
    const root = await mergeEveryKind();
    const status = await statusOf(root);
    const conflicts = await conflictsOf(root);
    const choose = (code: string) => ({ code, resolution: "choose", markerSize: 7 });
    expect(conflicts).toEqual({
      "both.tex": { code: "UU", resolution: "markers", markerSize: 7 },
      "add.tex": { code: "AA", resolution: "markers", markerSize: 7 },
      "gone-there.tex": choose("UD"),
      "gone-here.tex": choose("DU"),
      "ren.tex": choose("DD"),
      "ren-ours.tex": choose("AU"),
      "ren-theirs.tex": choose("UA"),
      "img.bin": choose("UU"),
    });
    expect(status.merging).toBe(true);
    expect(status.unresolved).toBe(8);
  });

  it("merge attribute and marker size", async () => {
    const root = await mergeEveryKind();
    const attributes = join(root, ".git", "info", "attributes");
    await writeFile(attributes, "both.tex -merge\n*.tex conflict-marker-size=10\n");
    const conflicts = await conflictsOf(root);
    expect(conflicts["both.tex"]).toEqual({ code: "UU", resolution: "choose", markerSize: 10 });
    expect(conflicts["add.tex"]).toEqual({ code: "AA", resolution: "markers", markerSize: 10 });
  });

  it.each([
    ["1e1", 7],
    ["0x3", 7],
    ["0", 7],
    ["2147483648", 7],
    ["2147483647", 2147483647],
  ])("reads a marker size of %s as %i", async (value, markerSize) => {
    const root = await mergeEveryKind();
    const attributes = join(root, ".git", "info", "attributes");
    await writeFile(attributes, `both.tex conflict-marker-size=${value}\n`);
    expect((await conflictsOf(root))["both.tex"]?.markerSize).toBe(markerSize);
  });

  it("does not offer markers for a conflict over the diff size limit", async () => {
    const large = (label: string) => `${label}\n`.repeat(500_000);
    const root = await makeMergeRepo(
      { "big.tex": large("base") },
      { "big.tex": large("ours") },
      { "big.tex": large("theirs") },
    );
    startMerge(root);
    expect((await conflictsOf(root))["big.tex"]?.resolution).toBe("choose");
  });

  it("does not offer markers when attributes cannot be read", async () => {
    const root = await mergeEveryKind();
    vi.stubEnv("GIT_ATTR_SOURCE", "no-such-tree");
    const conflicts = await conflictsOf(root);
    expect(conflicts["both.tex"]?.resolution).toBe("choose");
    expect(conflicts["add.tex"]?.resolution).toBe("choose");
  });

  it("only text-like merge attributes keep markers", async () => {
    const root = await mergeEveryKind();
    const attributes = join(root, ".git", "info", "attributes");
    await writeFile(attributes, "both.tex merge=union\nadd.tex merge=custom\n");
    const conflicts = await conflictsOf(root);
    expect(conflicts["both.tex"]?.resolution).toBe("markers");
    expect(conflicts["add.tex"]?.resolution).toBe("choose");
  });

  it("leaves symlinks to a choice and submodules to the terminal", async () => {
    const root = await makeMergeRepo({ "a.tex": "a\n" }, {}, {});
    const blob = git(root, "rev-parse", "HEAD:a.tex").trim();
    const commit = git(root, "rev-parse", "HEAD").trim();
    setUnmerged(root, "link", "120000", blob);
    setUnmerged(root, "module", "160000", commit);
    const conflicts = await conflictsOf(root);
    expect(conflicts.link?.resolution).toBe("choose");
    expect(conflicts.module?.resolution).toBe("terminal");
  });

  it("a project in a subfolder reports outside conflicts in the count only", async () => {
    const root = await makeMergeRepo(
      { "paper/a.tex": "base\n", "b.tex": "base\n" },
      { "paper/a.tex": "ours\n", "b.tex": "ours\n" },
      { "paper/a.tex": "theirs\n", "b.tex": "theirs\n" },
      "paper",
    );
    startMerge(root);
    const status = await statusOf(join(root, "paper"));
    expect(status.unresolved).toBe(2);
    expect(status.merging).toBe(true);
    expect(status.unstaged).toEqual([
      {
        path: "a.tex",
        originalPath: null,
        kind: "conflicted",
        conflict: { code: "UU", resolution: "markers", markerSize: 7 },
      },
    ]);
  });

  it("stash pop conflicts are unresolved but not merging", async () => {
    const root = await makeMergeRepo({ "a.tex": "base\n" }, {}, {});
    await writeFile(join(root, "a.tex"), "stashed\n");
    git(root, "stash", "-q");
    await writeFile(join(root, "a.tex"), "committed\n");
    git(root, "commit", "-q", "-a", "-m", "next");
    expect(() => git(root, "stash", "pop")).toThrow();
    const status = await statusOf(root);
    expect(status.merging).toBe(false);
    expect(status.unresolved).toBe(1);
  });

  it("the conflict diff compares against stage 2", async () => {
    const root = await mergeEveryKind();
    const repo = await GitRepository.open(root);
    const sides = await repo.diffSides({
      kind: "working",
      path: "both.tex",
      originalPath: null,
      staged: false,
    });
    expect(sides.original).toBe("ours\n");
    expect(sides.modified).toContain("<<<<<<<");
  });

  it("has no metadata folders outside a repository", async () => {
    const root = await makeProject({ "a.tex": "x" });
    expect(await (await GitRepository.open(root)).metadataDirs()).toEqual([]);
  });
});

describe("GitRepository merge guards", () => {
  it("unstaging a cleanly merged file is refused during a merge", async () => {
    const root = await mergeOneConflict();
    expect(git(root, "diff", "--cached", "--name-only")).toContain("clean.tex");
    await expectRefused(root, (repo) => repo.unstage(["clean.tex"]), MERGING);
  });

  it("unstage all and multi-file discard are refused during a merge", async () => {
    const root = await mergeOneConflict();
    await writeFile(join(root, "clean.tex"), "edited\n");
    await expectRefused(root, (repo) => repo.unstageAll(), MERGING);
    await expectRefused(root, (repo) => repo.discard(["clean.tex", "a.tex"]), MERGING);
  });

  it("discarding a folder or the whole project is refused during a merge", async () => {
    const root = await mergeOneConflict("paper");
    await writeFile(join(root, "paper", "clean.tex"), "edited\n");
    await writeFile(join(root, "paper", "new.tex"), "untracked\n");
    await expectRefused(root, (repo) => repo.discard(["paper"]), MERGING);
    await expectRefused(root, (repo) => repo.discard(["."]), MERGING);
    await expectRefused(root, (repo) => repo.discard(["."]), MERGING, join(root, "paper"));
  });

  it("discard and unstage are refused on a conflicted file", async () => {
    const merged = await mergeOneConflict();
    const conflicted = "a.tex is conflicted. Resolve it instead.";
    await expectRefused(merged, (repo) => repo.discard(["a.tex"]), conflicted);
    const nested = await mergeOneConflict("paper");
    const project = join(nested, "paper");
    await expectRefused(nested, (repo) => repo.discard(["a.tex"]), conflicted, project);
    const popped = await popConflict();
    await expectRefused(popped, (repo) => repo.discard(["a.tex"]), conflicted);
    await expectRefused(popped, (repo) => repo.unstage(["a.tex"]), conflicted);
    await expectRefused(popped, (repo) => repo.unstageAll(), conflicted);
  });

  it("switch, create, fetch upstream and merge are refused during a merge", async () => {
    const root = await mergeOneConflict();
    await expectRefused(root, (repo) => repo.switchBranch("other"), MERGING);
    await expectRefused(root, (repo) => repo.createBranch("fresh"), MERGING);
    await expectRefused(root, (repo) => repo.fetchUpstream(), MERGING);
    const repo = await GitRepository.open(root);
    expect(await repo.merge()).toEqual({ kind: "failed", message: MERGING });
  });

  it("stage and stage all refuse leftover markers", async () => {
    const root = await mergeOneConflict();
    const marked = "a.tex still has conflict markers.";
    await expectRefused(root, (repo) => repo.stage(["a.tex"]), marked);
    await expectRefused(root, (repo) => repo.stageAll(), marked);
    await writeFile(join(root, "a.tex"), "resolved\n");
    git(root, "add", "a.tex");
    await writeFile(join(root, "a.tex"), `resolved\n${MARKED}`);
    await expectRefused(root, (repo) => repo.stage(["a.tex"]), marked);
    await expectRefused(root, (repo) => repo.stageAll(), marked);
  });

  it("stage and commit refuse markers in a project subfolder", async () => {
    const root = await mergeOneConflict("paper");
    const project = join(root, "paper");
    const marked = "a.tex still has conflict markers.";
    await expectRefused(root, (repo) => repo.stage(["a.tex"]), marked, project);
    await expectRefused(root, (repo) => repo.stageAll(), marked, project);
    git(root, "add", "paper/a.tex");
    await expectRefused(root, (repo) => repo.finishMerge(), marked, project);
  });

  it("stage refuses a marker conflict deleted from the worktree", async () => {
    const root = await mergeOneConflict();
    await rm(join(root, "a.tex"));
    const choose = "Choose a version of a.tex first.";
    await expectRefused(root, (repo) => repo.stage(["a.tex"]), choose);
    await expectRefused(root, (repo) => repo.stageAll(), choose);
  });

  it.skipIf(process.platform === "win32")(
    "commit refuses markers in a file named like an index stage",
    async () => {
      const root = await makeMergeRepo(
        { "2:x.tex": "base\n" },
        { "2:x.tex": "ours\n" },
        { "2:x.tex": "theirs\n" },
      );
      startMerge(root);
      git(root, "add", "--", "2:x.tex");
      await expectRefused(
        root,
        (repo) => repo.finishMerge(),
        "2:x.tex still has conflict markers.",
      );
    },
  );

  it("previously resolved files are only scanned at stage while merging", async () => {
    const root = await mergeOneConflict();
    const repo = await GitRepository.open(root);
    await writeFile(join(root, "a.tex"), "resolved\n");
    expect(await repo.stageAll()).toEqual({ ok: true });
    expect(await repo.finishMerge()).toEqual({ ok: true });
    await writeFile(join(root, "a.tex"), MARKED);
    expect(await repo.stage(["a.tex"])).toEqual({ ok: true });
  });

  it("stage refuses markers in a CRLF file", async () => {
    const root = await mergeOneConflict();
    await writeFile(join(root, "a.tex"), MARKED.replaceAll("\n", "\r\n"));
    await expectRefused(root, (repo) => repo.stage(["a.tex"]), "a.tex still has conflict markers.");
  });

  it("stage refuses markers in a diff3 base section", async () => {
    const root = await makeMergeRepo(
      { "a.tex": "base\n" },
      { "a.tex": "ours\n" },
      { "a.tex": "theirs\n" },
    );
    git(root, "config", "merge.conflictStyle", "diff3");
    startMerge(root);
    const text = await readFile(join(root, "a.tex"), "utf8");
    const leftover = text
      .split("\n")
      .filter((line) => !/^(<{7}|={7}|>{7})/.test(line))
      .join("\n");
    expect(leftover).toContain("|||||||");
    await writeFile(join(root, "a.tex"), leftover);
    await expectRefused(root, (repo) => repo.stage(["a.tex"]), "a.tex still has conflict markers.");
  });

  it("stage all does not silently resolve a binary or modify/delete conflict", async () => {
    const root = await mergeEveryKind();
    const choose = (path: string) => `Choose a version of ${path} first.`;
    await expectRefused(root, (repo) => repo.stage(["img.bin"]), choose("img.bin"));
    await expectRefused(root, (repo) => repo.stage(["gone-there.tex"]), choose("gone-there.tex"));
    await expectRefused(root, (repo) => repo.stageAll(), choose("gone-here.tex"));
    setUnmerged(root, "module", "160000", git(root, "rev-parse", "HEAD").trim());
    await expectRefused(root, (repo) => repo.stage(["module"]), choose("module"));
  });

  it("commit refuses markers staged from a terminal", async () => {
    const root = await mergeOneConflict();
    git(root, "add", "a.tex");
    await expectRefused(root, (repo) => repo.finishMerge(), "a.tex still has conflict markers.");
  });

  it("commit refuses markers after a stash pop resolved in a terminal", async () => {
    const root = await popConflict();
    git(root, "add", "a.tex");
    await expectRefused(root, (repo) => repo.commit("pop"), "a.tex still has conflict markers.");
  });

  it("markers in a file that never conflicted are allowed", async () => {
    const root = await mergeOneConflict();
    const repo = await GitRepository.open(root);
    await writeFile(join(root, "a.tex"), "resolved\n");
    await writeFile(join(root, "notes.tex"), MARKED);
    expect(await repo.stageAll()).toEqual({ ok: true });
    expect(await repo.finishMerge()).toEqual({ ok: true });
    await writeFile(join(root, "notes.tex"), `${MARKED}more\n`);
    expect(await repo.stage(["notes.tex"])).toEqual({ ok: true });
    expect(await repo.commit("notes")).toEqual({ ok: true });
  });

  it("a resolved file with ======= only can be staged", async () => {
    const root = await mergeOneConflict();
    const repo = await GitRepository.open(root);
    await writeFile(join(root, "a.tex"), "ours\n=======\ntheirs\n");
    expect(await repo.stage(["a.tex"])).toEqual({ ok: true });
    expect(await repo.finishMerge()).toEqual({ ok: true });
  });
});

async function openWithBackups(project: string) {
  const backupRoot = await makeProject({});
  return { backupRoot, repo: await GitRepository.open(project, { backupRoot }) };
}

async function backupFiles(folder: string | null): Promise<Record<string, string>> {
  if (folder === null) throw new Error("expected a backup");
  const files = await worktree(folder);
  return Object.fromEntries(
    Object.entries(files).map(([path, data]) => [path, Buffer.from(data, "base64").toString()]),
  );
}

async function resolveAll(root: string): Promise<void> {
  await writeFile(join(root, "a.tex"), "resolved\n");
  git(root, "add", "a.tex");
}

describe("GitRepository finish merge", () => {
  it("finishes a resolved merge with two parents and no Conflicts list in the message", async () => {
    const root = await mergeOneConflict();
    await resolveAll(root);
    expect(await (await GitRepository.open(root)).finishMerge()).toEqual({ ok: true });
    expect(git(root, "rev-list", "--parents", "-1", "HEAD").trim().split(" ")).toHaveLength(3);
    expect(git(root, "log", "-1", "--format=%B")).not.toContain("Conflicts");
    expect(existsSync(join(root, ".git", "MERGE_HEAD"))).toBe(false);
  });

  it("finishes when nothing differs from HEAD", async () => {
    const root = await mergeOneConflict();
    git(root, "rm", "-q", "--cached", "clean.tex");
    git(root, "reset", "-q", "HEAD", "--", "clean.tex");
    await writeFile(join(root, "a.tex"), "ours\n");
    git(root, "add", "a.tex");
    expect(await (await GitRepository.open(root)).finishMerge()).toEqual({ ok: true });
    expect(git(root, "rev-list", "--parents", "-1", "HEAD").trim().split(" ")).toHaveLength(3);
  });

  it("finishes a no-commit merge without conflicts", async () => {
    const root = await makeMergeRepo({ "a.tex": "1\n" }, { "b.tex": "2\n" }, { "c.tex": "3\n" });
    git(root, "merge", "--no-commit", "-q", "other");
    expect(await (await GitRepository.open(root)).finishMerge()).toEqual({ ok: true });
    expect(existsSync(join(root, ".git", "MERGE_HEAD"))).toBe(false);
  });

  it("finishes from a subfolder project with changes outside it", async () => {
    const root = await makeMergeRepo(
      { "paper/a.tex": "base\n", "out.tex": "base\n" },
      { "paper/a.tex": "ours\n" },
      { "paper/a.tex": "theirs\n", "out.tex": "theirs\n" },
      "paper",
    );
    startMerge(root);
    await writeFile(join(root, "paper", "a.tex"), "resolved\n");
    git(root, "add", "paper/a.tex");
    const repo = await GitRepository.open(join(root, "paper"));
    expect(await repo.finishMerge()).toEqual({ ok: true });
  });

  it("refuses with unresolved files", async () => {
    const root = await mergeOneConflict();
    await expectRefused(root, (repo) => repo.finishMerge(), "Resolve every conflicted file first.");
  });

  it("refuses without a merge", async () => {
    const root = await makeMergeRepo({ "a.tex": "1\n" }, {}, {});
    await expectRefused(root, (repo) => repo.finishMerge(), "No merge is in progress.");
  });

  it("refuses markers staged from a terminal", async () => {
    const root = await mergeOneConflict();
    git(root, "add", "a.tex");
    await expectRefused(root, (repo) => repo.finishMerge(), "a.tex still has conflict markers.");
  });

  it("refuses a plain commit during a merge", async () => {
    const root = await mergeOneConflict();
    await resolveAll(root);
    await expectRefused(
      root,
      (repo) => repo.commit("merge"),
      "A merge is in progress. Use Finish merge.",
    );
  });
});

describe("GitRepository abort merge", () => {
  it("aborts after a merged file was edited, keeping the edit in the backup", async () => {
    const root = await mergeOneConflict();
    await writeFile(join(root, "clean.tex"), "theirs\nmy edit\n");
    const { repo } = await openWithBackups(root);
    const result = await repo.abortMerge();
    expect(result.message).toBeNull();
    expect(await readFile(join(root, "clean.tex"), "utf8")).toBe("base\n");
    expect(existsSync(join(root, ".git", "MERGE_HEAD"))).toBe(false);
    const backup = await backupFiles(result.backup);
    expect(backup["files/clean.tex"]).toBe("theirs\nmy edit\n");
    expect(backup["staged/clean.tex"]).toBe("theirs\n");
  });

  it("aborts with unresolved files and backs them up as they are", async () => {
    const root = await mergeOneConflict();
    const marked = await readFile(join(root, "a.tex"), "utf8");
    const result = await (await openWithBackups(root)).repo.abortMerge();
    expect(result.message).toBeNull();
    expect(await readFile(join(root, "a.tex"), "utf8")).toBe("ours\n");
    expect((await backupFiles(result.backup))["files/a.tex"]).toBe(marked);
  });

  it("keeps unstaged edits in untouched files", async () => {
    const root = await makeMergeRepo(
      { "a.tex": "base\n", "other.tex": "base\n" },
      { "a.tex": "ours\n" },
      { "a.tex": "theirs\n" },
    );
    startMerge(root);
    await writeFile(join(root, "other.tex"), "local\n");
    expect((await (await openWithBackups(root)).repo.abortMerge()).message).toBeNull();
    expect(await readFile(join(root, "other.tex"), "utf8")).toBe("local\n");
  });

  it("backs up a staged change in an untouched file", async () => {
    const root = await makeMergeRepo(
      { "a.tex": "base\n", "other.tex": "base\n" },
      { "a.tex": "ours\n" },
      { "a.tex": "theirs\n" },
    );
    startMerge(root);
    await writeFile(join(root, "other.tex"), "staged work\n");
    git(root, "add", "other.tex");
    const result = await (await openWithBackups(root)).repo.abortMerge();
    expect(result.message).toBeNull();
    expect((await backupFiles(result.backup))["files/other.tex"]).toBe("staged work\n");
  });

  it("backs up files outside the project folder", async () => {
    const root = await makeMergeRepo(
      { "paper/a.tex": "base\n", "out.tex": "base\n" },
      { "paper/a.tex": "ours\n" },
      { "paper/a.tex": "theirs\n", "out.tex": "theirs\n" },
      "paper",
    );
    startMerge(root);
    const result = await (await openWithBackups(join(root, "paper"))).repo.abortMerge();
    expect(result.message).toBeNull();
    const backup = await backupFiles(result.backup);
    expect(backup["files/out.tex"]).toBe("theirs\n");
    expect(Object.keys(backup)).toContain("files/paper/a.tex");
  });

  it("does not abort when the backup fails", async () => {
    const root = await mergeOneConflict();
    const file = join(await makeProject({ blocked: "x" }), "blocked");
    const before = await snapshot(root);
    const result = await (await GitRepository.open(root, { backupRoot: file })).abortMerge();
    expect(result.backup).toBeNull();
    expect(result.message).toContain("Couldn't save a backup, so nothing was changed.");
    expect(await snapshot(root)).toEqual(before);
  });

  it("reports the backup when git refuses the abort", async () => {
    const root = await makeMergeRepo(
      { "a.tex": "base\n", "gone.tex": "base\n" },
      { "a.tex": "ours\n" },
      { "a.tex": "theirs\n", "gone.tex": null },
    );
    startMerge(root);
    await writeFile(join(root, "gone.tex"), "recreated\n");
    const result = await (await openWithBackups(root)).repo.abortMerge();
    expect(result.message).toContain("Your files are saved in the backup.");
    expect((await backupFiles(result.backup))["files/gone.tex"]).toBe("recreated\n");
    expect(await readFile(join(root, "gone.tex"), "utf8")).toBe("recreated\n");
    expect(existsSync(join(root, ".git", "MERGE_HEAD"))).toBe(true);
  });
});

const CHOICE_CASES = [
  ["both.tex", "ours"],
  ["both.tex", "theirs"],
  ["add.tex", "ours"],
  ["add.tex", "theirs"],
  ["gone-there.tex", "ours"],
  ["gone-there.tex", "delete"],
  ["gone-here.tex", "theirs"],
  ["gone-here.tex", "delete"],
  ["ren.tex", "delete"],
  ["ren-ours.tex", "ours"],
  ["ren-ours.tex", "delete"],
  ["ren-theirs.tex", "theirs"],
  ["ren-theirs.tex", "delete"],
  ["img.bin", "ours"],
  ["img.bin", "theirs"],
] as const;

function stageBytes(root: string, stage: number, path: string): Buffer {
  return execFileSync("git", ["cat-file", "blob", `:${String(stage)}:${path}`], { cwd: root });
}

describe("GitRepository resolve conflict", () => {
  it.each(CHOICE_CASES)("resolves %s with %s", async (path, choice) => {
    const root = await mergeEveryKind();
    const expected = choice === "delete" ? null : stageBytes(root, choice === "ours" ? 2 : 3, path);
    const { repo } = await openWithBackups(root);
    expect(await repo.resolveConflict(path, choice)).toEqual({ ok: true });
    expect(git(root, "ls-files", "-u", "--", path)).toBe("");
    if (expected === null) {
      expect(existsSync(join(root, path))).toBe(false);
      expect(git(root, "ls-files", "--", path)).toBe("");
    } else {
      expect(await readFile(join(root, path))).toEqual(expected);
      expect(execFileSync("git", ["cat-file", "blob", `:0:${path}`], { cwd: root })).toEqual(
        expected,
      );
    }
  });

  it("resolves rename entries one by one and finishes the merge", async () => {
    const root = await mergeEveryKind();
    const { repo } = await openWithBackups(root);
    for (const [path, choice] of [
      ["both.tex", "ours"],
      ["add.tex", "theirs"],
      ["gone-there.tex", "ours"],
      ["gone-here.tex", "theirs"],
      ["ren.tex", "delete"],
      ["ren-ours.tex", "ours"],
      ["ren-theirs.tex", "delete"],
      ["img.bin", "theirs"],
    ] as const) {
      expect(await repo.resolveConflict(path, choice)).toEqual({ ok: true });
    }
    expect(await repo.finishMerge()).toEqual({ ok: true });
  });

  it("backs up a hand merged copy before overwriting it", async () => {
    const root = await mergeEveryKind();
    await writeFile(join(root, "both.tex"), "by hand\n");
    const { repo, backupRoot } = await openWithBackups(root);
    expect(await repo.resolveConflict("both.tex", "theirs")).toEqual({ ok: true });
    const [folder = ""] = await readdir(backupRoot);
    expect((await backupFiles(join(backupRoot, folder)))["files/both.tex"]).toBe("by hand\n");
  });

  it("does nothing when the backup fails", async () => {
    const root = await mergeEveryKind();
    const file = join(await makeProject({ blocked: "x" }), "blocked");
    const before = await snapshot(root);
    const repo = await GitRepository.open(root, { backupRoot: file });
    const result = await repo.resolveConflict("both.tex", "theirs");
    expect(result.ok).toBe(false);
    expect(await snapshot(root)).toEqual(before);
  });

  it("refuses a choice that is not offered", async () => {
    const root = await mergeEveryKind();
    await expectRefused(
      root,
      (repo) => repo.resolveConflict("gone-there.tex", "theirs"),
      "That choice isn't available for gone-there.tex.",
    );
  });

  it("refuses a path that is not conflicted", async () => {
    const root = await mergeOneConflict();
    await expectRefused(
      root,
      (repo) => repo.resolveConflict("clean.tex", "ours"),
      "clean.tex is not conflicted.",
    );
  });

  it("refuses without a merge", async () => {
    const root = await popConflict();
    await expectRefused(
      root,
      (repo) => repo.resolveConflict("a.tex", "theirs"),
      "No merge is in progress.",
    );
  });

  it("handles spaces and non-ASCII names", async () => {
    const name = "my chapitre é.tex";
    const root = await makeMergeRepo(
      { [name]: "base\n" },
      { [name]: "ours\n" },
      { [name]: "theirs\n" },
    );
    startMerge(root);
    expect((await conflictsOf(root))[name]?.resolution).toBe("markers");
    const { repo } = await openWithBackups(root);
    expect(await repo.resolveConflict(name, "theirs")).toEqual({ ok: true });
    expect(await readFile(join(root, name), "utf8")).toBe("theirs\n");
  });
});

function configureClone(root: string): void {
  git(root, "config", "user.name", "Test User");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
}

async function commitIn(root: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await writeFile(join(root, path), content);
  }
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", Object.keys(files).join(" "));
}

async function makeClones() {
  const bare = await makeProject({});
  git(bare, "init", "--bare", "-q", "-b", "main");
  const work = await makeProject({});
  initRepo(work, "-b", "main");
  configureClone(work);
  await commitIn(work, { "a.tex": "base\n", "b.tex": "base\n" });
  git(work, "remote", "add", "origin", bare);
  git(work, "push", "-q", "-u", "origin", "main");
  const other = await makeProject({});
  cloneRepo(other, bare);
  configureClone(other);
  const push = async (files: Record<string, string>) => {
    await commitIn(other, files);
    git(other, "push", "-q");
  };
  const pull = async () => {
    const repo = await GitRepository.open(work);
    expect(await repo.fetchUpstream()).toEqual({ ok: true });
    return repo.merge();
  };
  return { bare, work, other, push, pull };
}

async function diverged(theirs: Record<string, string> = { "a.tex": "theirs\n" }) {
  const clones = await makeClones();
  await clones.push(theirs);
  await commitIn(clones.work, { "b.tex": "ours\n" });
  return clones;
}

async function conflicting() {
  const clones = await makeClones();
  await clones.push({ "a.tex": "theirs\n" });
  await commitIn(clones.work, { "a.tex": "ours\n" });
  return clones;
}

async function globalConfig(text: string): Promise<void> {
  const file = join(await makeProject({ gitconfig: text }), "gitconfig");
  vi.stubEnv("GIT_CONFIG_GLOBAL", file);
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
}

function headSubject(root: string): string {
  return git(root, "log", "-1", "--format=%s").trim();
}

function parentCount(root: string): number {
  return git(root, "log", "-1", "--format=%P").trim().split(" ").length;
}

describe("GitRepository merge", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("merges diverged work cleanly with the default message", async () => {
    const { work, pull } = await diverged();
    expect(await pull()).toEqual({ kind: "done" });
    expect(await readFile(join(work, "a.tex"), "utf8")).toBe("theirs\n");
    expect(parentCount(work)).toBe(2);
    expect(headSubject(work)).toBe("Merge remote-tracking branch 'origin/main'");
  });

  it("fast-forwards when possible", async () => {
    const { work, push, pull } = await makeClones();
    await push({ "a.tex": "theirs\n" });
    expect(await pull()).toEqual({ kind: "done" });
    expect(parentCount(work)).toBe(1);
    expect(await readFile(join(work, "a.tex"), "utf8")).toBe("theirs\n");
  });

  it("leaves a merge in progress on conflicts", async () => {
    const { work, pull } = await conflicting();
    expect(await pull()).toEqual({ kind: "merging", message: null });
    expect((await statusOf(work)).merging).toBe(true);
  });

  it("reports a failing pre-merge-commit hook as a merge without conflicts", async () => {
    const { work, pull } = await diverged();
    await writeFile(
      join(work, ".git", "hooks", "pre-merge-commit"),
      "#!/bin/sh\necho hook says no >&2\nexit 1\n",
      { mode: 0o755 },
    );
    const result = await pull();
    expect(result.kind).toBe("merging");
    expect(result.kind === "merging" && result.message).toContain("hook says no");
    expect((await statusOf(work)).unresolved).toBe(0);
  });

  it.each([
    ["unstaged", "a.tex", false, "Commit your changes first, then pull again."],
    ["staged", "a.tex", true, "Commit your changes first, then pull again."],
    [
      "untracked",
      "new.tex",
      false,
      "Untracked files are in the way. Move or commit them, then pull again: new.tex",
    ],
  ])("refuses over %s changes", async (_, path, staged, message) => {
    const { work, pull } = await diverged({ [path]: "theirs\n" });
    await writeFile(join(work, path), "mine\n");
    if (staged) git(work, "add", path);
    expect(await pull()).toEqual({ kind: "failed", message });
    expect(await readFile(join(work, path), "utf8")).toBe("mine\n");
    expect((await statusOf(work)).merging).toBe(false);
  });

  it("explains unrelated histories", async () => {
    const { work, other, pull } = await makeClones();
    git(other, "switch", "-q", "--orphan", "fresh");
    await commitIn(other, { "z.tex": "z\n" });
    git(other, "push", "-q", "-f", "origin", "fresh:main");
    expect(await pull()).toEqual({
      kind: "failed",
      message: "The remote history is unrelated to this one, so it can't be merged here.",
    });
    expect((await statusOf(work)).merging).toBe(false);
  });

  it("explains a missing identity", async () => {
    const { work, pull } = await diverged();
    await globalConfig("[user]\n\tuseConfigOnly = true\n");
    git(work, "config", "--unset", "user.name");
    git(work, "config", "--unset", "user.email");
    const result = await pull();
    expect(result.kind !== "done" && result.message).toContain("Git needs your name and email");
  });

  it("explains a deleted upstream branch", async () => {
    const { work, bare } = await makeClones();
    git(bare, "update-ref", "-d", "refs/heads/main");
    const repo = await GitRepository.open(work);
    expect(await repo.fetchUpstream()).toEqual({ ok: true });
    expect(await repo.merge()).toEqual({
      kind: "failed",
      message: "The upstream branch no longer exists on the remote.",
    });
  });

  it("fetches only the upstream remote", async () => {
    const { work, push } = await makeClones();
    git(work, "remote", "add", "broken", join(work, "missing.git"));
    await push({ "a.tex": "theirs\n" });
    const repo = await GitRepository.open(work);
    expect(await repo.fetchUpstream()).toEqual({ ok: true });
    expect(await repo.merge()).toEqual({ kind: "done" });
  });

  it("refuses without an upstream", async () => {
    const work = await makeMergeRepo({ "a.tex": "base\n" }, {}, {});
    const repo = await GitRepository.open(work);
    expect(await repo.merge()).toEqual({
      kind: "failed",
      message: "This branch has no upstream branch.",
    });
  });

  it("still merges with merge.ff=only", async () => {
    const { work, pull } = await diverged();
    git(work, "config", "merge.ff", "only");
    expect(await pull()).toEqual({ kind: "done" });
  });

  it("does not autostash", async () => {
    const { work, pull } = await diverged();
    git(work, "config", "merge.autoStash", "true");
    await writeFile(join(work, "a.tex"), "mine\n");
    expect((await pull()).kind).toBe("failed");
    expect(git(work, "stash", "list")).toBe("");
  });

  it("is unchanged by merge.log and merge.stat", async () => {
    const { work, pull } = await diverged();
    git(work, "config", "merge.log", "true");
    git(work, "config", "merge.stat", "true");
    expect(await pull()).toEqual({ kind: "done" });
    expect(git(work, "log", "-1", "--format=%B").trim()).toBe(
      "Merge remote-tracking branch 'origin/main'",
    );
  });

  it.each([
    ["branch.main.mergeoptions", "--no-ff", "branch.main.mergeoptions"],
    ["merge.evil.driver", "touch pwned", "merge.evil.driver"],
    ["merge.default", "evil", "merge.default"],
  ])("refuses a repository %s", async (key, value, reported) => {
    const { work, pull } = await diverged();
    git(work, "config", key, value);
    const head = git(work, "rev-parse", "HEAD");
    expect(await pull()).toEqual({
      kind: "failed",
      message: `Git setting ${reported} changes how merges work. Remove it, then try again.`,
    });
    expect(git(work, "rev-parse", "HEAD")).toBe(head);
  });

  it("refuses global branch mergeoptions", async () => {
    const { work, pull } = await diverged();
    await globalConfig('[branch "main"]\n\tmergeoptions = -s ours\n');
    const head = git(work, "rev-parse", "HEAD");
    expect((await pull()).kind).toBe("failed");
    expect(git(work, "rev-parse", "HEAD")).toBe(head);
  });

  it("allows a global merge driver", async () => {
    const { pull } = await diverged();
    await globalConfig('[merge "mine"]\n\tdriver = false\n');
    expect(await pull()).toEqual({ kind: "done" });
  });

  it("never lets rerere resolve a conflict silently", async () => {
    const { work, pull } = await conflicting();
    git(work, "config", "rerere.enabled", "true");
    const ours = git(work, "rev-parse", "HEAD").trim();
    git(work, "fetch", "-q");
    expect(() => git(work, "merge", "origin/main")).toThrow();
    await writeFile(join(work, "a.tex"), "recorded\n");
    git(work, "commit", "-q", "-a", "--no-edit");
    git(work, "reset", "-q", "--hard", ours);
    expect(await pull()).toEqual({ kind: "merging", message: null });
    expect(await readFile(join(work, "a.tex"), "utf8")).toContain("<<<<<<< ");
  });

  it("writes plain merge markers despite a diff3 conflictStyle", async () => {
    const { work, pull } = await conflicting();
    git(work, "config", "merge.conflictStyle", "diff3");
    await pull();
    expect(await readFile(join(work, "a.tex"), "utf8")).not.toContain("|||||||");
  });
});

describe("GitRepository merge command guard", () => {
  it("does not merge when the repository config sets a signing program", async () => {
    const { work, push } = await diverged();
    await push({ "c.tex": "theirs\n" });
    git(work, "fetch", "-q");
    git(work, "config", "gpg.program", "false");
    const head = git(work, "rev-parse", "HEAD");
    const result = await (await GitRepository.open(work)).merge();
    expect(result.kind === "failed" && result.message).toContain("gpg.program");
    expect(git(work, "rev-parse", "HEAD")).toBe(head);
  });
});
