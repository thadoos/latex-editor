import { Facet } from "@codemirror/state";

export interface LiveContext {
  readonly path: string;
  readonly followLink: (href: string) => void;
  readonly imageUrl: (path: string) => Promise<string>;
}

export const liveContext = Facet.define<LiveContext, LiveContext | null>({
  combine: (values) => values[0] ?? null,
});
