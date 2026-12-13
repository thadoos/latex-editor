import { EditorView, WidgetType } from "@codemirror/view";
import { hydrateImages } from "../../markdown/hydrate-images";
import { renderMath } from "../../markdown/katex";
import { liveContext } from "./context";
import { toggleTask } from "./toggle-task";

function element(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

export class BulletWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const bullet = element("span", "cm-md-bullet");
    bullet.textContent = "•";
    return bullet;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

export class RuleWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    return element("span", "cm-md-rule");
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

export class CheckboxWidget extends WidgetType {
  constructor(private readonly checked: boolean) {
    super();
  }

  override eq(other: CheckboxWidget): boolean {
    return other.checked === this.checked;
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-md-task";
    box.checked = this.checked;
    box.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    box.addEventListener("click", (event) => {
      event.preventDefault();
      const toggle = toggleTask(view.state, view.posAtDOM(box));
      if (toggle !== null) {
        view.dispatch(toggle);
      }
    });
    return box;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

export class MathWidget extends WidgetType {
  constructor(
    private readonly tex: string,
    private readonly display: boolean,
  ) {
    super();
  }

  override eq(other: MathWidget): boolean {
    return other.tex === this.tex && other.display === this.display;
  }

  toDOM(): HTMLElement {
    const math = element("span", "cm-md-math");
    math.innerHTML = renderMath(this.tex, this.display);
    return math;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

export class ImageWidget extends WidgetType {
  constructor(
    private readonly source: string,
    private readonly alt: string,
  ) {
    super();
  }

  override eq(other: ImageWidget): boolean {
    return other.source === this.source && other.alt === this.alt;
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = element("span", "cm-md-image md-body");
    const image = document.createElement("img");
    image.dataset.src = this.source;
    image.alt = this.alt;
    wrapper.append(image);
    hydrate(view, wrapper);
    return wrapper;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

export class BlockWidget extends WidgetType {
  constructor(private readonly html: string) {
    super();
  }

  override eq(other: BlockWidget): boolean {
    return other.html === this.html;
  }

  toDOM(view: EditorView): HTMLElement {
    const block = element("div", "cm-md-block md-body");
    block.innerHTML = this.html;
    block.addEventListener("click", (event) => {
      event.preventDefault();
    });
    block.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const anchor = (event.target as Element).closest("a[href]");
      if (anchor !== null && (event.metaKey || event.ctrlKey)) {
        view.state.facet(liveContext)?.followLink(anchor.getAttribute("href") ?? "");
        return;
      }
      view.dispatch({ selection: { anchor: view.posAtDOM(block) } });
      view.focus();
    });
    hydrate(view, block);
    return block;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function hydrate(view: EditorView, root: HTMLElement): void {
  const context = view.state.facet(liveContext);
  if (context !== null) {
    hydrateImages(root, context.path, context.imageUrl, () => {
      view.requestMeasure();
    });
  }
}
