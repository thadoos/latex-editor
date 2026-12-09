import { posix } from "node:path";
import { hasDocumentClass, parseMagicComments } from "./magic-comments";

export interface RootFileInputs {
  readonly settingsRootFile: string | null;
  readonly activeFile: string | null;
  readonly texFiles: readonly string[];
  readonly readText: (relativePath: string) => Promise<string | null>;
}

function normalise(relativePath: string): string | null {
  const normalised = posix.normalize(relativePath.replace(/\\/g, "/"));
  if (normalised.startsWith("../") || normalised === ".." || posix.isAbsolute(normalised)) {
    return null;
  }
  return normalised;
}

function byDepthThenName(a: string, b: string): number {
  const depth = a.split("/").length - b.split("/").length;
  return depth !== 0 ? depth : a.localeCompare(b);
}

export async function resolveRootFile(inputs: RootFileInputs): Promise<string | null> {
  if (inputs.settingsRootFile !== null) {
    return normalise(inputs.settingsRootFile);
  }
  if (inputs.activeFile?.endsWith(".tex")) {
    const source = await inputs.readText(inputs.activeFile);
    if (source !== null) {
      const { root } = parseMagicComments(source);
      if (root !== null) {
        return normalise(posix.join(posix.dirname(inputs.activeFile), root));
      }
      if (hasDocumentClass(source)) {
        return inputs.activeFile;
      }
    }
  }
  const candidates = [...inputs.texFiles].sort(byDepthThenName);
  const preferred = candidates.includes("main.tex")
    ? ["main.tex", ...candidates.filter((file) => file !== "main.tex")]
    : candidates;
  for (const file of preferred) {
    const source = await inputs.readText(file);
    if (source !== null && hasDocumentClass(source)) {
      return file;
    }
  }
  return null;
}
