import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeProject } from "../test-support";
import { openGit } from "./open-git";
import { GitRepository } from "./repository";

afterEach(() => {
  vi.restoreAllMocks();
});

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
