import { describe, expect, it, vi } from "vitest";
import type { LatexAppApi } from "../../../shared/api";
import { bindGitApi } from "./bind-git-api";

describe("bindGitApi", () => {
  it("names the project on merge and push", async () => {
    const gitMerge = vi.fn(() => Promise.resolve({ kind: "done" as const }));
    const gitPush = vi.fn(() => Promise.resolve({ ok: true as const }));
    const api = { gitMerge, gitPush } as unknown as LatexAppApi;
    const bound = bindGitApi(api, "/project");

    await bound.gitMerge();
    await bound.gitPush();

    expect(gitMerge).toHaveBeenCalledWith("/project");
    expect(gitPush).toHaveBeenCalledWith("/project");
  });
});
