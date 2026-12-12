import { afterEach, describe, expect, it, vi } from "vitest";
import { textAround, textHintAt } from "./text-hint";

const text = (data: string) => ({ nodeName: "#text", data, childNodes: [] });
const element = (nodeName: string, ...childNodes: object[]) => ({ nodeName, childNodes });
const asNode = (node: object) => node as unknown as Node;

describe("textAround", () => {
  it("splits the layer text at the caret, keeping line breaks", () => {
    const caret = text("second line");
    const layer = element(
      "DIV",
      element("SPAN", text("first")),
      element("BR"),
      element("SPAN", caret),
    );

    expect(textAround(asNode(layer), asNode(caret), 6)).toEqual({
      before: "first\nsecond",
      after: " line",
    });
  });

  it("keeps 300 characters on each side", () => {
    const caret = text("a".repeat(1000));
    const hint = textAround(asNode(element("DIV", caret)), asNode(caret), 500);

    expect(hint?.before).toHaveLength(300);
    expect(hint?.after).toHaveLength(300);
  });

  it("returns null when the caret is outside the layer", () => {
    expect(textAround(asNode(element("DIV")), asNode(text("other")), 0)).toBeNull();
  });
});

describe("textHintAt", () => {
  const caret = text("hello");
  const span = element("SPAN", caret);
  const layer = element("DIV", span);
  const target = (self: object, contains: boolean) =>
    ({ ...self, closest: () => layer, contains: () => contains }) as unknown as Element;
  const stubCaret = () => {
    vi.stubGlobal("document", {
      caretPositionFromPoint: () => ({ offsetNode: caret, offset: 2 }),
    });
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the text around the clicked point", () => {
    stubCaret();

    expect(textHintAt(target(span, true), 1, 1)).toEqual({ before: "he", after: "llo" });
  });

  it("ignores a caret snapped to text away from the click", () => {
    stubCaret();

    expect(textHintAt(target(span, false), 1, 1)).toBeNull();
  });

  it("ignores a click on the layer itself", () => {
    stubCaret();
    const self = layer as unknown as Element & { closest: () => object; contains: () => boolean };
    Object.assign(self, { closest: () => self, contains: () => true });

    expect(textHintAt(self, 1, 1)).toBeNull();
  });
});
