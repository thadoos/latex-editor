import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, rm, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeProject, toForwardSlashes } from "../test-support";
import { cloneRepo, git, makeMergeRepo } from "./merge-fixtures";
import { GitRepository } from "./repository";

const UNSTAGED_DIFF = {
  kind: "working",
  path: "a.tex",
  originalPath: null,
  staged: false,
} as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

async function removeObject(root: string, spec: string): Promise<void> {
  const id = git(root, "rev-parse", spec).trim();
  await rm(join(root, ".git", "objects", id.slice(0, 2), id.slice(2)), { force: true });
}

async function makeHostilePartialClone(url: (marker: string) => string) {
  const work = await makeMergeRepo(
    { "a.tex": "base\n" },
    { "b.tex": "ours\n" },
    { "c.tex": "theirs\n" },
  );
  const marker = join(await makeProject({}), "pwned");
  git(work, "config", "core.repositoryformatversion", "1");
  git(work, "config", "extensions.partialClone", "origin");
  git(work, "config", "remote.origin.promisor", "true");
  git(work, "config", "remote.origin.url", url(marker));
  git(work, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  git(work, "config", "branch.main.remote", "origin");
  git(work, "config", "branch.main.merge", "refs/heads/main");
  git(work, "update-ref", "refs/remotes/origin/main", "other");
  await removeObject(work, "HEAD:a.tex");
  await removeObject(work, "other:c.tex");
  return { work, marker };
}

async function runEveryOperation(work: string): Promise<void> {
  const repo = await GitRepository.open(work);
  const head = git(work, "rev-parse", "HEAD").trim();
  const operations: (() => Promise<unknown>)[] = [
    () => repo.state(),
    () => repo.diffSides(UNSTAGED_DIFF),
    () => repo.diffSides({ ...UNSTAGED_DIFF, staged: true }),
    () => repo.diffSides({ kind: "commit", hash: head, path: "a.tex", originalPath: null }),
    () => repo.lineChanges("a.tex"),
    () => repo.log({ path: null, skip: 0, limit: 10 }),
    () => repo.commitFiles(head),
    () => repo.fetch(),
    () => repo.fetchUpstream(),
    () => repo.merge(),
    () => repo.push(),
    () => repo.switchBranch("other"),
  ];
  for (const operation of operations) await operation().catch(() => undefined);
}

function plainGitReadsBlob(work: string): void {
  spawnSync("git", ["cat-file", "blob", ":0:a.tex"], { cwd: work });
}

describe("hostile repository config", () => {
  it("cannot run an ext:: command however the protocols are allowed", async () => {
    const { work, marker } = await makeHostilePartialClone(
      (file) => `ext::sh -c touch% ${toForwardSlashes(file)}`,
    );
    git(work, "config", "protocol.allow", "always");
    git(work, "config", "protocol.ext.allow", "always");

    plainGitReadsBlob(work);
    expect(existsSync(marker)).toBe(true);
    await rm(marker);

    await runEveryOperation(work);
    expect(existsSync(marker)).toBe(false);
  });

  it("cannot run a custom command through a lazy fetch", async () => {
    const { work, marker } = await makeHostilePartialClone(() => "ssh://example.invalid/repo.git");
    git(work, "config", "core.sshCommand", `touch ${toForwardSlashes(marker)};`);

    plainGitReadsBlob(work);
    expect(existsSync(marker)).toBe(true);
    await rm(marker);

    await runEveryOperation(work);
    expect(existsSync(marker)).toBe(false);
  });

  it.skipIf(process.platform === "win32")(
    "cannot run a remote helper named by remote.<name>.vcs",
    async () => {
      const work = await makeMergeRepo({ "a.tex": "base\n" }, {}, {});
      const bin = await makeProject({});
      const marker = join(bin, "pwned");
      const helper = join(bin, "git-remote-evil");
      await writeFile(helper, `#!/bin/sh\ntouch '${marker}'\n`);
      await chmod(helper, 0o755);
      vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
      git(work, "config", "remote.origin.url", "anything");
      git(work, "config", "remote.origin.vcs", "evil");
      git(work, "config", "protocol.evil.allow", "always");

      spawnSync("git", ["fetch", "origin"], { cwd: work });
      expect(existsSync(marker)).toBe(true);
      await rm(marker);

      const repo = await GitRepository.open(work);
      expect((await repo.fetch()).ok).toBe(false);
      expect((await repo.push()).ok).toBe(false);
      expect(existsSync(marker)).toBe(false);
    },
  );

  it("still downloads missing files when merging an honest partial clone", async () => {
    const source = await makeMergeRepo({ "a.tex": "base\n" }, {}, {});
    const bare = await makeProject({});
    git(bare, "clone", "-q", "--bare", source, ".");
    git(bare, "config", "uploadpack.allowFilter", "true");
    const work = await makeProject({});
    cloneRepo(work, `file://${toForwardSlashes(bare)}`, "--filter=blob:none");
    git(work, "config", "user.name", "Test User");
    git(work, "config", "user.email", "test@example.com");
    await writeFile(join(source, "new.tex"), "from the remote\n");
    git(source, "add", "-A");
    git(source, "commit", "-q", "-m", "new");
    git(source, "push", "-q", bare, "main");

    const repo = await GitRepository.open(work);
    expect(await repo.fetchUpstream()).toEqual({ ok: true });
    expect(await repo.merge()).toEqual({ kind: "done" });
    expect(git(work, "show", "HEAD:new.tex")).toBe("from the remote\n");
  });
});
