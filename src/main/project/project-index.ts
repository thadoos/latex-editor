import { posix } from "node:path";
import type { BibEntry, LabelEntry, OutlineEntry, ProjectIndexData } from "../../shared/api";
import { parseBib } from "./bib-parser";

const SECTION_LEVELS: Readonly<Record<string, number>> = {
  part: 0,
  chapter: 1,
  section: 2,
  subsection: 3,
  subsubsection: 4,
  paragraph: 5,
};
const SECTION =
  /\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/;
const INCLUDE = /\\(?:input|include|subfile)\s*\{([^}]+)\}/g;
const LABEL = /\\label\s*\{([^}]+)\}/g;
const NEW_COMMAND =
  /\\(?:newcommand|renewcommand|providecommand|DeclareMathOperator|NewDocumentCommand|RenewDocumentCommand)\*?\s*\{?\\([A-Za-z@]+)\}?/g;
const NEW_ENVIRONMENT =
  /\\(?:newenvironment|renewenvironment|NewDocumentEnvironment|newtheorem)\*?\s*\{([^}]+)\}/g;
const USE_PACKAGE = /\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g;

function stripComment(line: string): string {
  const match = /(^|[^\\])%/.exec(line);
  return match === null ? line : line.slice(0, match.index + (match[1] ?? "").length);
}

function resolveInclude(target: string, texFiles: ReadonlySet<string>): string | null {
  const normalised = posix.normalize(target.trim());
  for (const candidate of [normalised, `${normalised}.tex`]) {
    if (texFiles.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export interface IndexSources {
  readonly files: readonly string[];
  readonly rootFile: string | null;
  readonly readText: (path: string) => Promise<string | null>;
}

export async function buildProjectIndex(
  sources: IndexSources,
): Promise<Omit<ProjectIndexData, "installedPackages">> {
  const texFiles = sources.files.filter((file) => file.endsWith(".tex"));
  const texSet = new Set(texFiles);
  const texts = new Map<string, string>();
  await Promise.all(
    texFiles.map(async (file) => {
      const text = await sources.readText(file);
      if (text !== null) {
        texts.set(file, text);
      }
    }),
  );

  const labels: LabelEntry[] = [];
  const commands = new Set<string>();
  const environments = new Set<string>();
  const packages = new Set<string>();
  for (const [file, text] of texts) {
    text.split("\n").forEach((rawLine, index) => {
      const line = stripComment(rawLine);
      for (const match of line.matchAll(LABEL)) {
        labels.push({ name: (match[1] ?? "").trim(), file, line: index + 1 });
      }
      for (const match of line.matchAll(NEW_COMMAND)) {
        commands.add(match[1] ?? "");
      }
      for (const match of line.matchAll(NEW_ENVIRONMENT)) {
        environments.add((match[1] ?? "").trim());
      }
      for (const match of line.matchAll(USE_PACKAGE)) {
        for (const name of (match[1] ?? "").split(",")) {
          packages.add(name.trim());
        }
      }
    });
  }

  const outline: OutlineEntry[] = [];
  const visited = new Set<string>();
  const walk = (file: string) => {
    if (visited.has(file)) {
      return;
    }
    visited.add(file);
    const text = texts.get(file);
    if (text === undefined) {
      return;
    }
    text.split("\n").forEach((rawLine, index) => {
      const line = stripComment(rawLine);
      const section = SECTION.exec(line);
      if (section?.[1] !== undefined) {
        outline.push({
          level: SECTION_LEVELS[section[1]] ?? 2,
          title: (section[2] ?? "").replace(/\s+/g, " ").trim(),
          file,
          line: index + 1,
        });
      }
      for (const include of line.matchAll(INCLUDE)) {
        const target = resolveInclude(include[1] ?? "", texSet);
        if (target !== null) {
          walk(target);
        }
      }
    });
  };
  if (sources.rootFile !== null && texts.has(sources.rootFile)) {
    walk(sources.rootFile);
  } else {
    [...texts.keys()].sort().forEach(walk);
  }

  const bibEntries: BibEntry[] = [];
  for (const file of sources.files.filter((path) => path.endsWith(".bib"))) {
    const text = await sources.readText(file);
    for (const entry of parseBib(text ?? "")) {
      bibEntries.push({
        key: entry.key,
        type: entry.type,
        title: entry.fields.title ?? "",
        author: entry.fields.author ?? entry.fields.editor ?? "",
        year: entry.fields.year ?? (entry.fields.date ?? "").slice(0, 4),
        file,
      });
    }
  }

  return {
    labels,
    bibEntries,
    outline,
    commands: [...commands].filter(Boolean).sort(),
    environments: [...environments].filter(Boolean).sort(),
    packages: [...packages].filter(Boolean).sort(),
    files: [...sources.files],
  };
}
