import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SETTINGS_FILE_NAME } from "./ignore";

export const ENGINES = ["pdflatex", "xelatex", "lualatex"] as const;
export type Engine = (typeof ENGINES)[number];

export interface ProjectSettings {
  readonly rootFile: string | null;
  readonly engine: Engine | null;
  readonly autoCompile: boolean;
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  rootFile: null,
  engine: null,
  autoCompile: true,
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
  };
}

export async function readProjectSettings(root: string): Promise<ProjectSettings> {
  try {
    return parseSettings(await readFile(join(root, SETTINGS_FILE_NAME), "utf8"));
  } catch {
    return DEFAULT_SETTINGS;
  }
}
