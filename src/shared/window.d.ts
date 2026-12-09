import type { LatexAppApi } from "./api";

declare global {
  interface Window {
    readonly latexApp: LatexAppApi;
  }
}
