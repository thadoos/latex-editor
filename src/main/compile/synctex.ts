import { realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { SyncTexBox } from "../../shared/api";
import { texSearchPath, type TexInstall } from "../tex/locate";
import { runProcess } from "./run-process";

export interface SourceLocation {
  readonly file: string;
  readonly line: number;
}

function records(output: string): Record<string, string>[] {
  const result: Record<string, string>[] = [];
  let current: Record<string, string> | null = null;
  for (const line of output.split(/\r?\n/)) {
    const match = /^(\w+):(.*)$/.exec(line);
    if (match?.[1] === undefined) {
      continue;
    }
    const [, key, value = ""] = match;
    if (key === "Page" || key === "Input") {
      current = {};
      result.push(current);
    }
    if (current !== null) {
      current[key] = value;
    }
  }
  return result;
}

function number(record: Record<string, string>, key: string): number | null {
  const value = Number(record[key]);
  return record[key] === undefined || !Number.isFinite(value) ? null : value;
}

export function parseViewOutput(output: string): SyncTexBox[] {
  const boxes: SyncTexBox[] = [];
  for (const record of records(output)) {
    const page = number(record, "Page");
    const h = number(record, "h");
    const v = number(record, "v");
    const width = number(record, "W");
    const height = number(record, "H");
    if (page === null || h === null || v === null || width === null || height === null) {
      continue;
    }
    boxes.push({ page, x: h, y: v - height, width, height });
  }
  const firstPage = boxes[0]?.page;
  return boxes.filter((box) => box.page === firstPage);
}

export function parseEditOutput(
  output: string,
): { readonly input: string; readonly line: number } | null {
  for (const record of records(output)) {
    const input = record.Input;
    const line = number(record, "Line");
    if (input !== undefined && input !== "" && line !== null && line > 0) {
      return { input, line };
    }
  }
  return null;
}

export async function toProjectFile(root: string, input: string): Promise<string | null> {
  const absolute = resolve(root, input);
  const roots = [root, await realpath(root).catch(() => root)];
  const candidates = [absolute, await realpath(absolute).catch(() => absolute)];
  for (const base of roots) {
    for (const candidate of candidates) {
      const path = relative(base, candidate);
      if (path !== "" && !path.startsWith("..") && !isAbsolute(path)) {
        return path.split(sep).join("/");
      }
    }
  }
  return null;
}

function synctexCommand(install: TexInstall): string {
  return join(install.binDir, process.platform === "win32" ? "synctex.exe" : "synctex");
}

export async function forwardSearch(
  install: TexInstall,
  pdfPath: string,
  sourcePath: string,
  line: number,
  column: number,
): Promise<SyncTexBox[]> {
  const result = await runProcess({
    command: synctexCommand(install),
    args: ["view", "-i", `${String(line)}:${String(column)}:${sourcePath}`, "-o", pdfPath],
    cwd: install.binDir,
    extraPath: texSearchPath(install),
    timeoutMs: 15_000,
  }).catch(() => null);
  return result?.exitCode === 0 ? parseViewOutput(result.output) : [];
}

export async function inverseSearch(
  install: TexInstall,
  root: string,
  pdfPath: string,
  page: number,
  x: number,
  y: number,
): Promise<SourceLocation | null> {
  const point = [page, x, y].map((value) => String(Math.round(value * 100) / 100)).join(":");
  const result = await runProcess({
    command: synctexCommand(install),
    args: ["edit", "-o", `${point}:${pdfPath}`],
    cwd: install.binDir,
    extraPath: texSearchPath(install),
    timeoutMs: 15_000,
  }).catch(() => null);
  const parsed = result?.exitCode === 0 ? parseEditOutput(result.output) : null;
  if (parsed === null) {
    return null;
  }
  const file = await toProjectFile(root, parsed.input);
  return file === null ? null : { file, line: parsed.line };
}
