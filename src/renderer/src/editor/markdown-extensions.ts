import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { tags } from "@lezer/highlight";
import { GFM } from "@lezer/markdown";
import { codeLanguage } from "../markdown/code-language";
import { editorExtensions, latexHighlight, type EditorHooks } from "./latex-extensions";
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

export function createMarkdownState(
  text: string,
  hooks: EditorHooks,
  vimMode: boolean,
  locked: boolean,
) {
  const profile = {
    language: [
      markdown({ extensions: GFM, codeLanguages: codeLanguage, completeHTMLTags: false }),
      syntaxHighlighting(markdownHighlight),
      syntaxHighlighting(latexHighlight),
    ],
    extras: [],
    bold: toggleMarkdownBold,
    italic: toggleMarkdownItalic,
  };
  return EditorState.create({
    doc: text,
    extensions: editorExtensions(hooks, vimMode, locked, profile),
  });
}
