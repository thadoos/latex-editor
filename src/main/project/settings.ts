import { readFileSync } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { SETTINGS_FILE_NAME } from "./ignore";
import { writeFileAtomic } from "./text-files";

export const ENGINES = ["pdflatex", "xelatex", "lualatex"] as const;
export type Engine = (typeof ENGINES)[number];

export interface ProjectSettings {
  readonly rootFile: string | null;
  readonly engine: Engine | null;
  readonly autoCompile: boolean;
  readonly name: string | null;
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  rootFile: null,
  engine: null,
  autoCompile: true,
  name: null,
};

export function isEngine(value: unknown): value is Engine {
  return typeof value === "string" && (ENGINES as readonly string[]).includes(value);
}

export function parseSettings(json: string): ProjectSettings {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return DEFAULT_SETTINGS;
  }
  if (typeof raw !== "object" || raw === null) {
    return DEFAULT_SETTINGS;
  }
  const record = raw as Record<string, unknown>;
  return {
    rootFile:
      typeof record.rootFile === "string" && record.rootFile !== "" ? record.rootFile : null,
    engine: isEngine(record.engine) ? record.engine : null,
    autoCompile:
      typeof record.autoCompile === "boolean" ? record.autoCompile : DEFAULT_SETTINGS.autoCompile,
    name: typeof record.name === "string" && record.name.trim() !== "" ? record.name.trim() : null,
  };
}

export function readProjectNameSync(root: string): string | null {
  try {
    return parseSettings(readFileSync(join(root, SETTINGS_FILE_NAME), "utf8")).name;
  } catch {
    return null;
  }
}

async function readSettingsRecord(path: string): Promise<Record<string, unknown>> {
  let json: string;
  try {
    if ((await lstat(path)).isSymbolicLink()) {
      throw new Error(`${SETTINGS_FILE_NAME} is a symbolic link, so the name was not saved.`);
    }
    json = await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return {};
    }
    throw error;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    raw = null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${SETTINGS_FILE_NAME} is not a JSON object, so the name was not saved.`);
  }
  return raw as Record<string, unknown>;
}

export async function writeProjectName(root: string, name: string): Promise<void> {
  const path = join(root, SETTINGS_FILE_NAME);
  const record = await readSettingsRecord(path);
  const trimmed = name.trim();
  const custom = trimmed === "" || trimmed === basename(root) ? null : trimmed;
  if (custom === null && !("name" in record)) {
    return;
  }
  if (custom === null) {
    delete record.name;
  } else {
    record.name = custom;
  }
  await writeFileAtomic(path, Buffer.from(`${JSON.stringify(record, null, 2)}\n`));
}

export async function readProjectSettings(root: string): Promise<ProjectSettings> {
  try {
    return parseSettings(await readFile(join(root, SETTINGS_FILE_NAME), "utf8"));
  } catch {
    return DEFAULT_SETTINGS;
  }
}
