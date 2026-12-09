export interface LatexAppApi {
  readonly platform: string;
}

declare global {
  interface Window {
    readonly latexApp: LatexAppApi;
  }
}
