import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { makeProject } from "../test-support";

export type Files = Record<string, string | Uint8Array | null>;

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
}

export function initRepo(root: string, ...args: string[]): void {
  git(root, "init", "-q", ...args);
  git(root, "config", "core.autocrlf", "false");
}

export function cloneRepo(root: string, source: string, ...args: string[]): void {
  git(root, "clone", "-q", "-c", "core.autocrlf=false", ...args, source, ".");
}

async function commitFiles(root: string, files: Files, message: string): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    if (content === null) {
      await rm(target);
      continue;
    }
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", message);
}

export async function makeMergeRepo(
  base: Files,
  ours: Files,
  theirs: Files,
  folder?: string,
): Promise<string> {
  const root = await makeProject({});
  initRepo(root, "-b", "main");
  git(root, "config", "user.name", "Test User");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  await commitFiles(root, base, "base");
  git(root, "switch", "-q", "-c", "other");
  await commitFiles(root, theirs, "theirs");
  git(root, "switch", "-q", "main");
  await commitFiles(root, ours, "ours");
  if (folder !== undefined) await mkdir(join(root, folder), { recursive: true });
  return root;
}

export function startMerge(root: string): void {
  spawnSync("git", ["merge", "other"], { cwd: root });
}

function lines(label: string): string {
  return [1, 2, 3, 4, 5].map((line) => `${label} line ${String(line)}`).join("\n") + "\n";
}

const RENAMED = lines("renamed");

export const EVERY_KIND: { base: Files; ours: Files; theirs: Files } = {
  base: {
    "both.tex": "base\n",
    "gone-there.tex": lines("gone there"),
    "gone-here.tex": lines("gone here"),
    "ren.tex": RENAMED,
    "img.bin": new Uint8Array([0, 1, 2]),
  },
  ours: {
    "both.tex": "ours\n",
    "add.tex": "added by ours\n",
    "gone-there.tex": lines("gone there") + "ours\n",
    "gone-here.tex": null,
    "ren.tex": null,
    "ren-ours.tex": RENAMED,
    "img.bin": new Uint8Array([0, 3, 4]),
  },
  theirs: {
    "both.tex": "theirs\n",
    "add.tex": "added by theirs\n",
    "gone-there.tex": null,
    "gone-here.tex": lines("gone here") + "theirs\n",
    "ren.tex": null,
    "ren-theirs.tex": RENAMED,
    "img.bin": new Uint8Array([0, 5, 6]),
  },
};
