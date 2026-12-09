import { isEngine, type Engine } from "../project/settings";

const ENGINE_FLAGS: Record<Engine, string> = {
  pdflatex: "-pdf",
  xelatex: "-xelatex",
  lualatex: "-lualatex",
};

export function chooseEngine(magicProgram: string | null, settingsEngine: Engine | null): Engine {
  if (isEngine(magicProgram)) {
    return magicProgram;
  }
  return settingsEngine ?? "pdflatex";
}

export function buildLatexmkArgs(rootFile: string, engine: Engine, outDir: string): string[] {
  return [
    "-norc",
    ENGINE_FLAGS[engine],
    "-interaction=nonstopmode",
    "-file-line-error",
    "-synctex=1",
    `-outdir=${outDir}`,
    rootFile.startsWith("-") ? `./${rootFile}` : rootFile,
  ];
}
