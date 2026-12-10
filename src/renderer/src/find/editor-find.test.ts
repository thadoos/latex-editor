import { getSearchQuery, SearchQuery } from "@codemirror/search";
import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { CodeMirror } from "@replit/codemirror-vim";
import { describe, expect, it } from "vitest";
import {
  changeEditorQuery,
  countMatches,
  editorFindExtension,
  getAppQuery,
  openEditorFind,
  replaceAllEditorMatches,
  replaceEditorMatch,
  stepEditorFind,
} from "./editor-find";

const count = (doc: string, search: string, selection: [number, number] = [0, 0], regexp = false) =>
  countMatches(
    EditorState.create({ doc, selection: EditorSelection.single(...selection) }),
    new SearchQuery({ search, regexp }),
  );

describe("countMatches", () => {
  it("reports which match is selected", () => {
    expect(count("ab ab ab", "ab", [3, 5])).toEqual({ current: 2, total: 3, capped: false });
  });

  it("has no current match when the selection is elsewhere", () => {
    expect(count("ab ab", "ab")).toEqual({ current: 0, total: 2, capped: false });
  });

  it("caps long result lists", () => {
    expect(count("a".repeat(1500), "a")).toEqual({ current: 0, total: 999, capped: true });
  });

  it("counts nothing for an invalid pattern", () => {
    expect(count("((", "(", [0, 0], true)).toEqual({ current: 0, total: 0, capped: false });
  });
});

function editorWith(doc: string) {
  const fake = {
    state: EditorState.create({ doc, extensions: editorFindExtension() }),
    dispatch(spec: TransactionSpec) {
      fake.state = fake.state.update(spec).state;
    },
    plugin: () => null,
  };
  const view = fake as unknown as EditorView;
  const vim = new CodeMirror(view);
  return {
    view,
    vimSearch: (query: RegExp) => {
      vim.addOverlay({ query });
    },
    vimClearHighlight: () => {
      vim.removeOverlay();
    },
    appQuery: () => getAppQuery(view.state),
    selected: () =>
      view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to),
    select: (from: number, to: number) => {
      view.dispatch({ selection: EditorSelection.range(from, to) });
    },
    text: () => view.state.doc.toString(),
  };
}

describe("find query next to a vim search", () => {
  it("opens empty and literal after only vim has searched", () => {
    const editor = editorWith("x$x^2$ foo");
    editor.vimSearch(/\bfoo\b/);

    openEditorFind(editor.view);

    expect(editor.appQuery()).toMatchObject({ search: "", regexp: false });
    changeEditorQuery(editor.view, { search: "$x^2$" });
    expect(editor.selected()).toBe("$x^2$");
  });

  it("restores its own query and options when reopened", () => {
    const editor = editorWith("Foo foo");
    openEditorFind(editor.view);
    changeEditorQuery(editor.view, { search: "Foo", replace: "bar", caseSensitive: true });
    editor.select(0, 0);
    editor.vimSearch(/zzz/i);

    openEditorFind(editor.view);

    expect(getSearchQuery(editor.view.state)).toMatchObject({
      search: "Foo",
      replace: "bar",
      caseSensitive: true,
      regexp: false,
      wholeWord: false,
    });
  });

  it("still prefills from the selection", () => {
    const editor = editorWith("alpha beta");
    editor.vimSearch(/alpha/);
    editor.select(6, 10);

    openEditorFind(editor.view);

    expect(editor.appQuery().search).toBe("beta");
  });

  it("keeps its query while the open bar sees vim search and clear", () => {
    const editor = editorWith("one two");
    openEditorFind(editor.view);
    changeEditorQuery(editor.view, { search: "one" });

    editor.vimSearch(/two/);
    editor.vimClearHighlight();

    expect(editor.appQuery()).toMatchObject({ search: "one", regexp: false });
  });

  it.each([false, true])("steps through its own matches (previous: %s)", (previous) => {
    const editor = editorWith("one two one two");
    openEditorFind(editor.view);
    changeEditorQuery(editor.view, { search: "one" });
    editor.vimSearch(/two/);

    stepEditorFind(editor.view, previous);

    expect(editor.view.state.selection.main).toMatchObject({ from: 8, to: 11 });
  });

  it("changes an option of its own query, not vim's", () => {
    const editor = editorWith("one two");
    openEditorFind(editor.view);
    changeEditorQuery(editor.view, { search: "one" });
    editor.vimSearch(/two/);

    changeEditorQuery(editor.view, { wholeWord: true });

    expect(editor.appQuery()).toMatchObject({ search: "one", wholeWord: true, regexp: false });
  });

  it("replaces its own matches", () => {
    const editor = editorWith("one two one");
    openEditorFind(editor.view);
    changeEditorQuery(editor.view, { search: "one" });
    changeEditorQuery(editor.view, { replace: "1" });
    editor.vimSearch(/two/);

    replaceEditorMatch(editor.view);
    expect(editor.text()).toBe("1 two one");

    editor.vimSearch(/two/);
    replaceAllEditorMatches(editor.view);
    expect(editor.text()).toBe("1 two 1");
  });
});
