import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { runProcess, withSearchPath } from "./run-process";

describe("withSearchPath", () => {
  it("merges the differently cased Path into PATH on Windows", () => {
    const env = { Path: "C:\\Windows", OTHER: "1" };
    expect(withSearchPath(env, "C:\\tex", "win32")).toStrictEqual({
      PATH: "C:\\tex;C:\\Windows",
      OTHER: "1",
    });
    expect(env).toStrictEqual({ Path: "C:\\Windows", OTHER: "1" });
  });

  it("lets the later key win on Windows and leaves only one PATH", () => {
    const env = { Path: "C:\\Windows", PATH: "C:\\override" };
    expect(withSearchPath(env, "C:\\tex", "win32")).toStrictEqual({
      PATH: "C:\\tex;C:\\override",
    });
    expect(env).toStrictEqual({ Path: "C:\\Windows", PATH: "C:\\override" });
  });

  it("keeps the system path on Windows when there is nothing to add", () => {
    const env = { Path: "C:\\Windows" };
    expect(withSearchPath(env, "", "win32")).toStrictEqual({ PATH: "C:\\Windows" });
    expect(env).toStrictEqual({ Path: "C:\\Windows" });
  });

  it("treats Path as a distinct variable elsewhere", () => {
    const env = { PATH: "/usr/bin", Path: "/other" };
    expect(withSearchPath(env, "/tex", "linux")).toStrictEqual({
      PATH: "/tex:/usr/bin",
      Path: "/other",
    });
    expect(env).toStrictEqual({ PATH: "/usr/bin", Path: "/other" });
  });
});

describe("runProcess", () => {
  it("stops the whole process tree when it times out", async () => {
    const sleep = "setTimeout(() => {}, 20000)";
    const parent = [
      'const { spawn } = require("node:child_process");',
      `spawn(process.execPath, ["-e", ${JSON.stringify(sleep)}], { stdio: "inherit" });`,
      sleep,
    ].join("\n");

    const started = Date.now();
    const result = await runProcess({
      command: process.execPath,
      args: ["-e", parent],
      cwd: tmpdir(),
      extraPath: "",
      timeoutMs: 2000,
    });

    expect(result.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(10_000);
  }, 30_000);
});
