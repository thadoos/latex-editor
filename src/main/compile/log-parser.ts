import { isAbsolute, relative, sep } from "node:path";
import type { Problem } from "../../shared/api";

const FILE_OPEN =
  /^\(((?:\.{1,2}\/|\/|[A-Za-z]:[\\/])[^\s()]*|[^\s()]+\.(?:tex|sty|cls|cfg|def|clo|fd|bbl|aux|toc|lof|lot|ltx|out|nav|snm))/;
const FILE_LINE_ERROR = /^((?:\.{1,2}\/|\/|[A-Za-z]:[\\/])?[^\s:][^:]*\.\w+):(\d+): (.+)$/;
const WARNING_START = /^(?:LaTeX|Package (\S+)|Class (\S+)) Warning: (.*)$/;
const IGNORED_WARNINGS = [
  /Label\(s\) may have changed/,
  /^There were undefined (?:references|citations)/,
  /Font shape/,
  /Size substitutions/,
];
const INPUT_LINE = /on input line (\d+)/;
const BOX_WARNING =
  /^Overfull \\([hv])box \((.+?)\) (?:in paragraph |detected |has occurred while \\output is active )?(?:at lines? (\d+))?/;

export function projectFile(root: string, file: string): string | null {
  const absolute = isAbsolute(file);
  const fromRoot = absolute ? relative(root, file) : file.replace(/^\.\//, "");
  const normalised = fromRoot.split(sep).join("/");
  if (normalised === "" || normalised.startsWith("../") || isAbsolute(normalised)) {
    return null;
  }
  return normalised;
}

class FileStack {
  readonly #stack: (string | null)[] = [];

  constructor(private readonly root: string) {}

  get current(): string | null {
    for (let index = this.#stack.length - 1; index >= 0; index--) {
      const file = this.#stack[index];
      if (file !== undefined && file !== null) {
        return file;
      }
    }
    return null;
  }

  consume(line: string): void {
    let index = 0;
    while (index < line.length) {
      const char = line[index];
      if (char === "(") {
        const match = FILE_OPEN.exec(line.slice(index));
        if (match?.[1] !== undefined) {
          this.#stack.push(projectFile(this.root, match[1]));
          index += match[0].length;
          continue;
        }
        this.#stack.push(null);
      } else if (char === ")") {
        this.#stack.pop();
      }
      index++;
    }
  }
}

function parseWarning(
  lines: readonly string[],
  start: number,
  stack: FileStack,
): { problem: Problem | null; end: number } {
  const match = WARNING_START.exec(lines[start] ?? "");
  const packageName = match?.[1] ?? match?.[2];
  let message = match?.[3] ?? "";
  let end = start;
  const continuation =
    packageName === undefined ? /^ {2,}\S/ : new RegExp(`^\\(${packageName}\\)\\s+`);
  while (end + 1 < lines.length && continuation.test(lines[end + 1] ?? "")) {
    end++;
    message += ` ${(lines[end] ?? "").replace(continuation, "").trim()}`;
  }
  message = message.trim();
  if (IGNORED_WARNINGS.some((pattern) => pattern.test(message))) {
    return { problem: null, end };
  }
  const line = INPUT_LINE.exec(message)?.[1];
  return {
    problem: {
      severity: "warning",
      file: stack.current,
      line: line === undefined ? null : Number(line),
      message: packageName === undefined ? message : `${packageName}: ${message}`,
    },
    end,
  };
}

export function parseLog(log: string, root: string): Problem[] {
  const lines = log.split(/\r?\n/);
  const stack = new FileStack(root);
  const problems: Problem[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const error = FILE_LINE_ERROR.exec(line);
    if (error?.[1] !== undefined && error[2] !== undefined && error[3] !== undefined) {
      problems.push({
        severity: "error",
        file: projectFile(root, error[1]),
        line: Number(error[2]),
        message: error[3].replace(/^LaTeX Error: /, ""),
      });
      continue;
    }
    if (WARNING_START.test(line)) {
      const { problem, end } = parseWarning(lines, index, stack);
      if (problem !== null) {
        problems.push(problem);
      }
      index = end;
      continue;
    }
    const box = BOX_WARNING.exec(line);
    if (box !== null) {
      problems.push({
        severity: "warning",
        file: stack.current,
        line: box[3] === undefined ? null : Number(box[3]),
        message: `Overfull \\${box[1] ?? "h"}box (${box[2] ?? ""})`,
      });
      continue;
    }
    stack.consume(line);
  }
  return dedupe(problems);
}

const BIBTEX_MISSING_DATABASE = /I couldn't open database file (\S+)/g;
const BIBER_ERROR = /^ERROR - (.+)$/gm;

export function parseToolOutput(output: string): Problem[] {
  const problems: Problem[] = [];
  for (const match of output.matchAll(BIBTEX_MISSING_DATABASE)) {
    problems.push({
      severity: "error",
      file: null,
      line: null,
      message: `BibTeX could not open ${match[1] ?? ""}`,
    });
  }
  for (const match of output.matchAll(BIBER_ERROR)) {
    problems.push({
      severity: "error",
      file: null,
      line: null,
      message: `biber: ${match[1] ?? ""}`,
    });
  }
  return dedupe(problems);
}

function dedupe(problems: readonly Problem[]): Problem[] {
  const seen = new Set<string>();
  return problems.filter((problem) => {
    const key = `${problem.severity}|${problem.file ?? ""}|${String(problem.line)}|${problem.message}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
