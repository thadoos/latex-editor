import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import { posix, win32 } from "node:path";
import { killProcessTree } from "../kill-process-tree";

export interface ProcessResult {
  readonly exitCode: number | null;
  readonly output: string;
  readonly timedOut: boolean;
}

export interface RunOptions {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly extraPath: string;
  readonly timeoutMs: number;
  readonly env?: Readonly<Record<string, string>>;
}

const MAX_OUTPUT_CHARS = 200_000;

export function withSearchPath(
  env: NodeJS.ProcessEnv,
  extraPath: string,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  const windows = platform === "win32";
  const isSearchPath = (name: string) =>
    windows ? name.toUpperCase() === "PATH" : name === "PATH";
  const entries = Object.entries(env);
  const current = entries
    .filter(([name, value]) => isSearchPath(name) && value !== undefined)
    .at(-1)?.[1];
  return {
    ...Object.fromEntries(entries.filter(([name]) => !isSearchPath(name))),
    PATH: [extraPath, current].filter(Boolean).join((windows ? win32 : posix).delimiter),
  };
}

export function runProcess(options: RunOptions): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const env = withSearchPath({ ...process.env, ...options.env }, options.extraPath);
    let child: ChildProcessByStdio<null, Readable, Readable>;
    try {
      child = spawn(options.command, options.args, {
        cwd: options.cwd,
        env,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
        detached: process.platform !== "win32",
      });
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    let output = "";
    let timedOut = false;
    const append = (chunk: Buffer) => {
      output = (output + chunk.toString("utf8")).slice(-MAX_OUTPUT_CHARS);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child, "SIGKILL");
    }, options.timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, output, timedOut });
    });
  });
}
