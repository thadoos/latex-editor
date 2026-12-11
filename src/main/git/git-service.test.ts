import { execFileSync } from "node:child_process";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "../test-support";
import { watchGitMetadata } from "./git-watcher";
import { GitService } from "./git-service";
import { GitRepository } from "./repository";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function makeService(notify: () => void, debounceMs = 20) {
  const root = await makeProject({ "a.tex": "one\n" });
  execFileSync("git", ["init", "-q"], { cwd: root });
  const service = new GitService(await GitRepository.open(root), notify, debounceMs);
  return { root, service };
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
    const watcher = watchGitMetadata(root, onChange, 30);
    await sleep(100);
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

  it("is a no-op without a .git folder", async () => {
    const root = await makeProject({ "a.tex": "one\n" });
    const watcher = watchGitMetadata(root, vi.fn(), 10);
    expect(() => {
      watcher.close();
    }).not.toThrow();
  });
});
