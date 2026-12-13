import { classHighlighter, highlightCode } from "@lezer/highlight";
import MarkdownIt, { type StateBlock, type StateCore, type StateInline } from "markdown-it";
import { codeLanguage } from "./code-language";
import { frontMatterEnd } from "./front-matter";
import { renderMath } from "./katex";
import { matchBlockMath, matchInlineMath } from "./math";
import { createSlugger } from "./slug";

const TASK = /^\[([ xX])\](?: |$)/;
const INTERRUPTS = ["paragraph", "reference", "blockquote", "list"];

const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true });
markdown.linkify.set({ fuzzyLink: false });

const escape = (text: string) => markdown.utils.escapeHtml(text);

function line(state: StateBlock, index: number): string {
  return state.src.slice(
    (state.bMarks[index] ?? 0) + (state.tShift[index] ?? 0),
    state.eMarks[index],
  );
}

function inlineMath(state: StateInline, silent: boolean): boolean {
  const match = matchInlineMath(state.src.slice(0, state.posMax), state.pos);
  if (match === null) {
    return false;
  }
  if (!silent) {
    const token = state.push("math_inline", "math", 0);
    token.content = match.tex;
    token.meta = { display: match.display };
  }
  state.pos = match.end;
  return true;
}

function blockMath(state: StateBlock, start: number, end: number, silent: boolean): boolean {
  const indent = (state.sCount[start] ?? 0) - state.blkIndent;
  if (indent >= 4 || !line(state, start).startsWith("$$")) {
    return false;
  }
  const lines: string[] = [];
  for (let index = start; index < end; index += 1) {
    if ((state.sCount[index] ?? 0) < state.blkIndent) {
      break;
    }
    lines.push(line(state, index));
  }
  const match = matchBlockMath(lines, 0);
  if (match === null) {
    return false;
  }
  if (!silent) {
    state.line = start + match.endLine + 1;
    const token = state.push("math_block", "math", 0);
    token.content = match.tex;
    token.map = [start, state.line];
    token.block = true;
  }
  return true;
}

function frontMatter(state: StateBlock, start: number, _end: number, silent: boolean): boolean {
  if (start !== 0 || state.level !== 0 || state.blkIndent !== 0) {
    return false;
  }
  const lines = state.src.split("\n");
  const closing = frontMatterEnd(lines);
  if (closing === null) {
    return false;
  }
  if (!silent) {
    state.line = closing + 1;
    const token = state.push("fence", "code", 0);
    token.content = `${lines.slice(1, closing).join("\n")}\n`;
    token.info = "yaml";
    token.meta = { frontMatter: true };
    token.map = [0, state.line];
  }
  return true;
}

function headingIds(state: StateCore): void {
  const slug = createSlugger();
  state.tokens.forEach((token, index) => {
    if (token.type === "heading_open") {
      const children = state.tokens[index + 1]?.children ?? [];
      token.attrSet("id", slug(children.map((child) => child.content).join("")));
    }
  });
}

function taskLists(state: StateCore): void {
  state.tokens.forEach((token, index) => {
    const item = state.tokens[index - 2];
    const first = token.children?.[0];
    if (token.type !== "inline" || item?.type !== "list_item_open" || first?.type !== "text") {
      return;
    }
    const task = TASK.exec(first.content);
    if (task === null) {
      return;
    }
    first.content = first.content.slice(task[0].length);
    const checkbox = new state.Token("html_inline", "", 0);
    const checked = task[1] === " " ? "" : " checked";
    checkbox.content = `<input class="md-task" type="checkbox" disabled${checked}> `;
    token.children?.unshift(checkbox);
    item.attrJoin("class", "md-task-item");
  });
}

function sourceLines(state: StateCore): void {
  for (const token of state.tokens) {
    if (token.map !== null && token.nesting >= 0) {
      token.attrSet("data-line", String(token.map[0] + 1));
    }
  }
}

function highlight(code: string, info: string): string {
  const language = codeLanguage(info);
  if (language === null) {
    return escape(code);
  }
  let html = "";
  highlightCode(
    code,
    language.parser.parse(code),
    classHighlighter,
    (text, classes) => {
      html += classes === "" ? escape(text) : `<span class="${classes}">${escape(text)}</span>`;
    },
    () => {
      html += "\n";
    },
  );
  return html;
}

markdown.block.ruler.before("table", "front_matter", frontMatter);
markdown.block.ruler.before("fence", "math_block", blockMath, { alt: INTERRUPTS });
markdown.inline.ruler.after("escape", "math_inline", inlineMath);
markdown.core.ruler.push("task_lists", taskLists);
markdown.core.ruler.push("source_lines", sourceLines);
markdown.core.ruler.push("heading_ids", headingIds);

markdown.renderer.rules.math_inline = (tokens, index) => {
  const token = tokens[index];
  const display = (token?.meta as { display?: boolean } | null)?.display === true;
  return renderMath(token?.content ?? "", display);
};

markdown.renderer.rules.math_block = (tokens, index, _options, _env, renderer) => {
  const token = tokens[index];
  if (token === undefined) {
    return "";
  }
  return `<div class="md-math"${renderer.renderAttrs(token)}>${renderMath(token.content, true)}</div>\n`;
};

markdown.renderer.rules.fence = markdown.renderer.rules.code_block = (
  tokens,
  index,
  _options,
  _env,
  renderer,
) => {
  const token = tokens[index];
  if (token === undefined) {
    return "";
  }
  const isFrontMatter = (token.meta as { frontMatter?: boolean } | null)?.frontMatter === true;
  const classes = isFrontMatter ? "md-code md-front-matter" : "md-code";
  const code = highlight(token.content, token.info);
  return `<pre class="${classes}"${renderer.renderAttrs(token)}><code>${code}</code></pre>\n`;
};

markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  if (token === undefined) {
    return "";
  }
  const source = escape(String(token.attrGet("src") ?? ""));
  const alt = escape(renderer.renderInlineAsText(token.children ?? [], options, env));
  return `<img data-src="${source}" alt="${alt}">`;
};

export function renderMarkdown(text: string): string {
  return markdown.render(text);
}

export function parseMarkdown(text: string) {
  return markdown.parse(text, {});
}
