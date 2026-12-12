import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { git, makeMergeRepo } from "./merge-fixtures";
import { runGit, stopGit, timeoutFor } from "./run-git";

describe("git timeouts", () => {
  it("gives commands that change the project far longer than reads", () => {
    const write = timeoutFor({ cwd: ".", args: ["merge"] });
    expect(write).toBeGreaterThanOrEqual(10 * 60_000);
    expect(timeoutFor({ cwd: ".", args: ["status"], readOnly: true })).toBe(60_000);
    expect(timeoutFor({ cwd: ".", args: ["fetch"], network: true })).toBe(120_000);
    expect(timeoutFor({ cwd: ".", args: ["merge"], timeoutMs: 5 })).toBe(5);
  });

  it.skipIf(process.platform === "win32")(
    "stops a hung hook and leaves no index lock behind",
    async () => {
      const root = await makeMergeRepo({ "a.tex": "base\n" }, {}, {});
      await writeFile(join(root, ".git", "hooks", "pre-commit"), "#!/bin/sh\nsleep 20\n", {
        mode: 0o755,
      });
      await writeFile(join(root, "a.tex"), "changed\n");
      git(root, "add", "a.tex");

      const started = Date.now();
      const result = await runGit({ cwd: root, args: ["commit", "-m", "x"], timeoutMs: 500 });

      expect(result.timedOut).toBe(true);
      expect(Date.now() - started).toBeLessThan(10_000);
      expect(existsSync(join(root, ".git", "index.lock"))).toBe(false);
    },
    30_000,
  );
});

describe("stopping git", () => {
  it("signals the child itself on Windows, which has no process groups", () => {
    const kill = vi.fn(() => true);
    stopGit({ pid: 4242, kill }, "SIGTERM", "win32");
    expect(kill).toHaveBeenCalledWith("SIGTERM");
  });

  it("signals the whole group elsewhere", () => {
    const kill = vi.fn(() => true);
    const signal = vi.spyOn(process, "kill").mockImplementation(() => true);
    stopGit({ pid: 4242, kill }, "SIGTERM", "darwin");
    expect(signal).toHaveBeenCalledWith(-4242, "SIGTERM");
    expect(kill).not.toHaveBeenCalled();
    signal.mockRestore();
  });
});
