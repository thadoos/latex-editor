import { execFile } from "node:child_process";
import { win32 } from "node:path";

type RunTool = (command: string, args: readonly string[], onFailure: () => void) => void;

const runWithExecFile: RunTool = (command, args, onFailure) => {
  try {
    execFile(command, args, { windowsHide: true }, (error) => {
      if (error !== null) onFailure();
    });
  } catch {
    onFailure();
  }
};

export function killProcessTree(
  child: { readonly pid?: number | undefined; kill(signal: NodeJS.Signals): boolean },
  signal: NodeJS.Signals,
  platform: NodeJS.Platform = process.platform,
  runTool: RunTool = runWithExecFile,
): void {
  if (child.pid === undefined) {
    child.kill(signal);
    return;
  }
  if (platform === "win32") {
    const taskkill = win32.join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "taskkill.exe",
    );
    runTool(taskkill, ["/pid", String(child.pid), "/t", "/f"], () => {
      child.kill(signal);
    });
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    return;
  }
}
