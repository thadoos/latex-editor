import type { PdfTextHint } from "../sync/locate-word";

const HINT_REACH = 300;

function flatten(node: Node): Node[] {
  return [node, ...Array.from(node.childNodes).flatMap(flatten)];
}

function textOf(node: Node): string {
  if (node.nodeName === "#text") {
    return (node as CharacterData).data;
  }
  return node.nodeName === "BR" ? "\n" : "";
}

export function textAround(layer: Node, node: Node, offset: number): PdfTextHint | null {
  const nodes = flatten(layer);
  const at = nodes.indexOf(node);
  if (at === -1 || node.nodeName !== "#text") {
    return null;
  }
  const text = nodes.map(textOf).join("");
  const caret = nodes.slice(0, at).map(textOf).join("").length + offset;
  return {
    before: text.slice(Math.max(caret - HINT_REACH, 0), caret),
    after: text.slice(caret, caret + HINT_REACH),
  };
}

export function textHintAt(target: Element, x: number, y: number): PdfTextHint | null {
  const layer = target.closest(".textLayer");
  if (layer === null || layer === target) {
    return null;
  }
  const caret = document.caretPositionFromPoint(x, y);
  if (caret === null || !target.contains(caret.offsetNode)) {
    return null;
  }
  return textAround(layer, caret.offsetNode, caret.offset);
}
