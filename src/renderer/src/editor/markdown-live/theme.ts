import { EditorView } from "@codemirror/view";

export const liveTheme = EditorView.theme({
  "&.cm-editor .cm-scroller": { fontFamily: "var(--font-ui)", lineHeight: "1.65" },
  ".cm-md-h1": { fontSize: "1.8em", fontWeight: "700", lineHeight: "1.3" },
  ".cm-md-h2": { fontSize: "1.45em", fontWeight: "700", lineHeight: "1.3" },
  ".cm-md-h3": { fontSize: "1.2em", fontWeight: "700" },
  ".cm-md-h4, .cm-md-h5, .cm-md-h6": { fontWeight: "700" },
  ".cm-md-strong": { fontWeight: "700" },
  ".cm-md-em": { fontStyle: "italic" },
  ".cm-md-strike": { textDecoration: "line-through" },
  ".cm-md-code": {
    fontFamily: "var(--font-mono)",
    fontSize: "0.9em",
    backgroundColor: "var(--control)",
    borderRadius: "4px",
  },
  ".cm-md-link": { color: "var(--accent)", textDecoration: "underline" },
  ".cm-md-quote": { borderLeft: "3px solid var(--hairline)", color: "var(--muted)" },
  ".cm-md-fence": {
    fontFamily: "var(--font-mono)",
    fontSize: "0.9em",
    backgroundColor: "var(--hover)",
  },
  ".cm-md-front-matter": {
    fontFamily: "var(--font-mono)",
    fontSize: "0.9em",
    color: "var(--muted)",
  },
  ".cm-md-bullet": { color: "var(--muted)" },
  ".cm-md-rule": {
    display: "inline-block",
    width: "100%",
    verticalAlign: "middle",
    borderTop: "1px solid var(--hairline)",
  },
  ".cm-md-task": { margin: "0 0.4em 0 0", verticalAlign: "middle" },
  ".cm-md-block": { padding: "2px 2px 2px 6px", cursor: "text", whiteSpace: "normal" },
  ".cm-md-block > :last-child": { marginBottom: "0" },
});
