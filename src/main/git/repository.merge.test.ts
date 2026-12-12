import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GitChange } from "../../shared/git";
import { makeProject } from "../test-support";
import { EVERY_KIND, git, makeMergeRepo, startMerge } from "./merge-fixtures";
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
