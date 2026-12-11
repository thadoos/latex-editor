import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";

export interface RunGitOptions {
  readonly cwd: string;
  readonly args: readonly string[];
  readonly input?: string;
  readonly readOnly?: boolean;
  readonly timeoutMs?: number;
  readonly network?: boolean;
}

export interface RunGitResult {
  readonly exitCode: number | null;
  readonly stdout: Buffer;
  readonly stderr: string;
  readonly timedOut: boolean;
}

const DEFAULT_TIMEOUT_MS = 60_000;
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

export function runGit(options: RunGitOptions): Promise<RunGitResult> {
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !STRIPPED_ENV.includes(name)),
      ),
      GIT_TERMINAL_PROMPT: "0",
      LC_ALL: "C",
    };
    if (options.readOnly === true) env.GIT_OPTIONAL_LOCKS = "0";
    const network = options.network === true;
    if (network) env.GIT_ALLOW_PROTOCOL = ALLOWED_PROTOCOLS;
    let timedOut = false;
    let child: ChildProcessByStdio<Writable, Readable, Readable>;
    try {
      child = spawn("git", [...BASE_ARGS, ...(network ? NETWORK_ARGS : []), ...options.args], {
        cwd: options.cwd,
        env,
        shell: false,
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
    const timer = setTimeout(
      () => {
        timedOut = true;
        child.kill("SIGKILL");
      },
      options.timeoutMs ?? (network ? NETWORK_TIMEOUT_MS : DEFAULT_TIMEOUT_MS),
    );
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({
        exitCode,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString("utf8"),
        timedOut,
      });
    });
  });
}
