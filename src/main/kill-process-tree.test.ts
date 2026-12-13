import { win32 } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { killProcessTree } from "./kill-process-tree";

describe("killProcessTree", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("runs taskkill by absolute path on Windows", () => {
    const kill = vi.fn(() => true);
    const runTool =
      vi.fn<(command: string, args: readonly string[], onFailure: () => void) => void>();
    killProcessTree({ pid: 4242, kill }, "SIGTERM", "win32", runTool);

    expect(runTool).toHaveBeenCalledTimes(1);
    const [command, args] = runTool.mock.calls[0] ?? [];
    expect(command).toMatch(/System32\\taskkill\.exe$/);
    expect(win32.isAbsolute(command ?? "")).toBe(true);
    expect(args).toEqual(["/pid", "4242", "/t", "/f"]);
    expect(kill).not.toHaveBeenCalled();
  });

  it("signals the child itself when taskkill fails", () => {
    const kill = vi.fn(() => true);
    killProcessTree({ pid: 4242, kill }, "SIGTERM", "win32", (_command, _args, onFailure) => {
      onFailure();
    });
    expect(kill).toHaveBeenCalledWith("SIGTERM");
  });

  it("signals the whole group elsewhere", () => {
    const kill = vi.fn(() => true);
    const signal = vi.spyOn(process, "kill").mockImplementation(() => true);
    killProcessTree({ pid: 4242, kill }, "SIGTERM", "darwin");
    expect(signal).toHaveBeenCalledWith(-4242, "SIGTERM");
    expect(kill).not.toHaveBeenCalled();
  });

  it("ignores a group that cannot be signalled", () => {
    const signal = vi.spyOn(process, "kill").mockImplementation(() => {
      throw new Error("ESRCH");
    });
    expect(() => {
      killProcessTree({ pid: 4242, kill: vi.fn(() => true) }, "SIGKILL", "darwin");
    }).not.toThrow();
    expect(signal).toHaveBeenCalledWith(-4242, "SIGKILL");
  });

  it("signals the child itself when it has no pid", () => {
    const kill = vi.fn(() => true);
    const signal = vi.spyOn(process, "kill").mockImplementation(() => true);
    killProcessTree({ pid: undefined, kill }, "SIGTERM", "darwin");
    expect(kill).toHaveBeenCalledWith("SIGTERM");
    expect(signal).not.toHaveBeenCalled();
  });
});
