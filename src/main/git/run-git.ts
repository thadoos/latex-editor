import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";

export interface RunGitOptions {
  readonly cwd: string;
  readonly args: readonly string[];
  readonly input?: string;
  readonly readOnly?: boolean;
  readonly timeoutMs?: number;
  readonly network?: boolean;
  readonly lazyFetch?: boolean;
}

export interface RunGitResult {
  readonly exitCode: number | null;
  readonly stdout: Buffer;
  readonly stderr: string;
  readonly timedOut: boolean;
}

const READ_TIMEOUT_MS = 60_000;
const WRITE_TIMEOUT_MS = 10 * 60_000;
const KILL_GRACE_MS = 5_000;
const NETWORK_TIMEOUT_MS = 120_000;
const NETWORK_ARGS = ["-c", "protocol.ext.allow=never"];
const ALLOWED_PROTOCOLS = "file:git:http:https:ssh";
const STRIPPED_ENV = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_NAMESPACE",
];
const BASE_ARGS = ["--no-pager", "-c", "core.quotepath=off", "-c", "core.fsmonitor=false"];

export function timeoutFor(options: RunGitOptions): number {
  if (options.timeoutMs !== undefined) return options.timeoutMs;
  if (options.network === true) return NETWORK_TIMEOUT_MS;
  return options.readOnly === true ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS;
}

function hasProcessGroups(platform: NodeJS.Platform): boolean {
  return platform !== "win32";
}

export function stopGit(
  child: { readonly pid?: number | undefined; kill(signal: NodeJS.Signals): boolean },
  signal: NodeJS.Signals,
  platform: NodeJS.Platform = process.platform,
): void {
  if (child.pid === undefined || !hasProcessGroups(platform)) {
    child.kill(signal);
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    return;
  }
}

export function runGit(options: RunGitOptions): Promise<RunGitResult> {
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !STRIPPED_ENV.includes(name)),
      ),
      GIT_TERMINAL_PROMPT: "0",
      LC_ALL: "C",
      GIT_ALLOW_PROTOCOL: ALLOWED_PROTOCOLS,
    };
    if (options.readOnly === true) env.GIT_OPTIONAL_LOCKS = "0";
    const network = options.network === true;
    if (!network && options.lazyFetch !== true) env.GIT_NO_LAZY_FETCH = "1";
    let timedOut = false;
    let child: ChildProcessByStdio<Writable, Readable, Readable>;
    try {
      child = spawn("git", [...BASE_ARGS, ...(network ? NETWORK_ARGS : []), ...options.args], {
        cwd: options.cwd,
        env,
        shell: false,
        detached: hasProcessGroups(process.platform),
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.stdin.on("error", () => undefined);
    child.stdin.end(options.input ?? "");
    let killTimer: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => {
      timedOut = true;
      stopGit(child, "SIGTERM");
      killTimer = setTimeout(() => {
        stopGit(child, "SIGKILL");
      }, KILL_GRACE_MS);
    }, timeoutFor(options));
    child.on("error", (error) => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      reject(error);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      resolve({
        exitCode,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString("utf8"),
        timedOut,
      });
    });
  });
}
