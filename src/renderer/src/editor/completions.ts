import {
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete";
import type { ProjectIndexData } from "../../../shared/api";
import {
  COMMON_PACKAGES,
  CORE_COMMANDS,
  ENVIRONMENTS,
  IMAGE_EXTENSIONS,
  PACKAGE_COMMANDS,
  PACKAGE_ENVIRONMENTS,
  type CommandSpec,
} from "./latex-data";

export type IndexGetter = () => ProjectIndexData | null;

const CITE = /\\(?:[a-zA-Z]*cite[a-zA-Z]*|nocite)\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/;
const REF = /\\(?:ref|eqref|pageref|autoref|cref|Cref|nameref|vref|labelcref)\{([^}]*)$/;
const PACKAGE = /\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]*)$/;
const BEGIN = /\\begin\{([^}]*)$/;
const END = /\\end\{([^}]*)$/;
const FILE_ARGUMENT =
  /\\(includegraphics|input|include|subfile|bibliography|addbibresource|lstinputlisting)(?:\[[^\]]*\])?\{([^}]*)$/;
const COMMAND = /\\[a-zA-Z@]*$/;

function lastListItem(argument: string): string {
  return argument.slice(argument.lastIndexOf(",") + 1).trimStart();
}

function argumentResult(
  context: CompletionContext,
  pattern: RegExp,
  options: () => Completion[],
  list = false,
): CompletionResult | null {
  const before = context.matchBefore(/[^\n]*$/);
  const match = before === null ? null : pattern.exec(before.text);
  if (match === null) {
    return null;
  }
  const argument = match[match.length - 1] ?? "";
  const typed = list ? lastListItem(argument) : argument;
  return {
    from: context.pos - typed.length,
    options: options(),
    validFor: list ? /^[^,}]*$/ : /^[^}]*$/,
  };
}

function usedPackages(index: ProjectIndexData | null): readonly string[] {
  return index?.packages ?? [];
}

function commandCompletion(spec: CommandSpec, detail: string): Completion {
  const label = `\\${spec.name}`;
  return spec.snippet === undefined
    ? { label, type: "keyword", detail }
    : snippetCompletion(spec.snippet, { label, type: "function", detail });
}

export function availableCommands(index: ProjectIndexData | null): Completion[] {
  const seen = new Set<string>();
  const completions: Completion[] = [];
  const add = (spec: CommandSpec, detail: string) => {
    if (!seen.has(spec.name)) {
      seen.add(spec.name);
      completions.push(commandCompletion(spec, detail));
    }
  };
  CORE_COMMANDS.forEach((spec) => {
    add(spec, "");
  });
  for (const name of usedPackages(index)) {
    PACKAGE_COMMANDS[name]?.forEach((spec) => {
      add(spec, name);
    });
  }
  index?.commands.forEach((name) => {
    add({ name }, "project");
  });
  return completions;
}

export function availableEnvironments(index: ProjectIndexData | null): string[] {
  const names = new Set(ENVIRONMENTS);
  for (const name of usedPackages(index)) {
    PACKAGE_ENVIRONMENTS[name]?.forEach((environment) => names.add(environment));
  }
  index?.environments.forEach((environment) => names.add(environment));
  return [...names];
}

function fileOptions(index: ProjectIndexData | null, command: string): Completion[] {
  const files = index?.files ?? [];
  const byExtension = (extensions: readonly string[], keepExtension: boolean) =>
    files
      .filter((file) =>
        extensions.some((extension) => file.toLowerCase().endsWith(`.${extension}`)),
      )
      .map((file) => ({
        label: keepExtension ? file : file.replace(/\.[^.]+$/, ""),
        type: "variable",
      }));
  switch (command) {
    case "includegraphics":
      return byExtension(IMAGE_EXTENSIONS, true);
    case "bibliography":
      return byExtension(["bib"], false);
    case "addbibresource":
      return byExtension(["bib"], true);
    case "input":
      return byExtension(["tex"], true);
    case "lstinputlisting":
      return files.map((file) => ({ label: file, type: "variable" }));
    default:
      return byExtension(["tex"], false);
  }
}

export function latexCompletionSource(getIndex: IndexGetter): CompletionSource {
  return (context) => {
    const index = getIndex();

    const cite = argumentResult(
      context,
      CITE,
      () =>
        (index?.bibEntries ?? []).map((entry) => ({
          label: entry.key,
          type: "text",
          detail: entry.year,
          info: [entry.title, entry.author].filter(Boolean).join(" - "),
        })),
      true,
    );
    if (cite !== null) {
      return cite;
    }

    const ref = argumentResult(context, REF, () =>
      (index?.labels ?? []).map((label) => ({
        label: label.name,
        type: "constant",
        detail: `${label.file}:${String(label.line)}`,
      })),
    );
    if (ref !== null) {
      return ref;
    }

    const usePackage = argumentResult(
      context,
      PACKAGE,
      () =>
        [...new Set([...COMMON_PACKAGES, ...(index?.installedPackages ?? [])])].map((name) => ({
          label: name,
          type: "namespace",
          boost: COMMON_PACKAGES.includes(name) ? 1 : 0,
        })),
      true,
    );
    if (usePackage !== null) {
      return usePackage;
    }

    const begin = argumentResult(context, BEGIN, () =>
      availableEnvironments(index).map((name) =>
        snippetCompletion(`${name}}\n\t\${}\n\\end{${name}}`, { label: name, type: "type" }),
      ),
    );
    if (begin !== null) {
      return begin;
    }

    const end = argumentResult(context, END, () =>
      availableEnvironments(index).map((name) => ({
        label: name,
        type: "type",
        apply: `${name}}`,
      })),
    );
    if (end !== null) {
      return end;
    }

    const before = context.matchBefore(/[^\n]*$/);
    const file = before === null ? null : FILE_ARGUMENT.exec(before.text);
    if (file !== null) {
      const typed = file[2] ?? "";
      return {
        from: context.pos - typed.length,
        options: fileOptions(index, file[1] ?? ""),
        validFor: /^[^}]*$/,
      };
    }

    const word = context.matchBefore(COMMAND);
    if (word === null || (word.from === word.to && !context.explicit)) {
      return null;
    }
    return { from: word.from, options: availableCommands(index), validFor: /^\\[a-zA-Z@]*$/ };
  };
}
