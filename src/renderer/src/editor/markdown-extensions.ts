import { commonmarkLanguage, markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, Language, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import { GFM, MarkdownParser } from "@lezer/markdown";
import { codeLanguage } from "../markdown/code-language";
import { markdownSyntax } from "../markdown/lezer-syntax";
import { editorExtensions, latexHighlight, type EditorHooks } from "./latex-extensions";
import { markdownLive, markdownModeCompartment } from "./markdown-live";
import { liveContext, type LiveContext } from "./markdown-live/context";
import { toggleMarkdownBold, toggleMarkdownItalic } from "./text-style";

const markdownHighlight = HighlightStyle.define([
  { tag: tags.heading, color: "var(--syn-command)", fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "var(--accent)" },
  { tag: tags.monospace, color: "var(--syn-string)" },
  { tag: tags.quote, color: "var(--muted)" },
  { tag: [tags.processingInstruction, tags.contentSeparator], color: "var(--faint)" },
]);

function markdownBase(): Language {
  const { data, parser } = commonmarkLanguage;
  if (!(parser instanceof MarkdownParser)) {
    throw new TypeError("The markdown parser is not configurable");
  }
  return new Language(data, parser.configure([GFM, ...markdownSyntax]), [], "markdown");
}

const baseLanguage = markdownBase();

export type LiveHooks = EditorHooks & LiveContext;

export function createMarkdownState(
  text: string,
  hooks: LiveHooks,
  vimMode: boolean,
  locked: boolean,
  live: boolean,
) {
  const profile = {
    language: [
      markdown({ base: baseLanguage, codeLanguages: codeLanguage, completeHTMLTags: false }),
      syntaxHighlighting(markdownHighlight),
      syntaxHighlighting(latexHighlight),
    ],
    extras: [liveContext.of(hooks), markdownModeCompartment.of(live ? markdownLive() : [])],
    bold: toggleMarkdownBold,
    italic: toggleMarkdownItalic,
  };
  return EditorState.create({
    doc: text,
    extensions: editorExtensions(hooks, vimMode, locked, profile),
  });
}
