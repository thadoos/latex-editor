import { EditorState, type TransactionSpec } from "@codemirror/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activeTheme, remeasureExtension, remeasureOnce } from "./remeasure";

const measured = { heightChanged: true, docChanged: false };

function setup() {
  vi.useFakeTimers();
  const dispatched: TransactionSpec[] = [];
  const view = {
    state: EditorState.create({ extensions: remeasureExtension() }),
    dispatch: (spec: TransactionSpec) => {
      dispatched.push(spec);
      view.state = view.state.update(spec).state;
    },
  };
  return { dispatched, view, plugin: remeasureOnce(view) };
}

describe("remeasure after the first measure", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("changes the theme once, after line heights are first measured", () => {
    const { dispatched, plugin } = setup();

    plugin.update({ heightChanged: false, docChanged: false });
    plugin.update({ heightChanged: true, docChanged: true });
    vi.runAllTimers();
    expect(dispatched).toHaveLength(0);
    plugin.update(measured);
    plugin.update(measured);
    vi.runAllTimers();

    expect(dispatched).toHaveLength(1);
  });

  it("still changes the theme when the tab is shown again", () => {
    const { view, plugin } = setup();
    plugin.update(measured);
    vi.runAllTimers();
    const first = view.state;

    remeasureOnce(view).update(measured);
    vi.runAllTimers();

    expect(activeTheme(view.state)).not.toBe(activeTheme(first));
  });

  it("does nothing once destroyed", () => {
    const { dispatched, plugin } = setup();

    plugin.update(measured);
    plugin.destroy();
    vi.runAllTimers();

    expect(dispatched).toHaveLength(0);
  });
});
