import { StreamLanguage, type Language } from "@codemirror/language";
import { c, cpp, java } from "@codemirror/legacy-modes/mode/clike";
import { javascript, json, typescript } from "@codemirror/legacy-modes/mode/javascript";
import { python } from "@codemirror/legacy-modes/mode/python";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { stex } from "@codemirror/legacy-modes/mode/stex";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";

const LANGUAGES: readonly (readonly [readonly string[], Language])[] = [
  [["tex", "latex"], StreamLanguage.define(stex)],
  [["python", "py"], StreamLanguage.define(python)],
  [["javascript", "js", "jsx"], StreamLanguage.define(javascript)],
  [["typescript", "ts", "tsx"], StreamLanguage.define(typescript)],
  [["json"], StreamLanguage.define(json)],
  [["sh", "bash", "shell", "zsh"], StreamLanguage.define(shell)],
  [["c", "h"], StreamLanguage.define(c)],
  [["cpp", "c++"], StreamLanguage.define(cpp)],
  [["java"], StreamLanguage.define(java)],
  [["yaml", "yml"], StreamLanguage.define(yaml)],
];

const BY_NAME = new Map(
  LANGUAGES.flatMap(([names, language]) => names.map((name) => [name, language] as const)),
);

export function codeLanguage(info: string): Language | null {
  return BY_NAME.get(info.trim().split(/\s+/)[0]?.toLowerCase() ?? "") ?? null;
}
