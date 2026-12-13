import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { openEditorFind, stepEditorFind } from "../find/editor-find";
import { hydrateImages } from "../markdown/hydrate-images";
import { renderMarkdown } from "../markdown/render";
import { lineForOffset, offsetForLine, type LineBlock } from "../markdown/scroll";
import { paneRegistry } from "../panes/pane-registry";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

function lineBlocks(scroller: HTMLElement, text: string): LineBlock[] {
  const padding = Number.parseFloat(getComputedStyle(scroller).paddingTop);
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop + padding;
  const blocks = Array.from(scroller.querySelectorAll<HTMLElement>("[data-line]"), (element) => ({
    line: Number(element.dataset.line),
    top: element.getBoundingClientRect().top - origin,
  }));
  const bottom = scroller.querySelector(".md-body")?.getBoundingClientRect().bottom ?? origin;
  return [...blocks, { line: text.split("\n").length + 1, top: bottom - origin }];
}

export function MarkdownReadingView({ path }: { readonly path: string }) {
  const workspace = useWorkspace();
  const { settings } = useWorkspaceSnapshot();
  const fontSize = settings?.editorFontSize;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const restoredTopRef = useRef<number | null>(null);
  const [text, setText] = useState(() => workspace.documentText(path) ?? "");
  const html = useMemo(() => ({ __html: renderMarkdown(text) }), [text]);

  useEffect(
    () =>
      workspace.onDocumentChanged((changed) => {
        if (changed === path) {
          setText(workspace.documentText(path) ?? "");
        }
      }),
    [path, workspace],
  );

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body !== null) {
      hydrateImages(body, path, (image) => workspace.imageUrl(image));
    }
  }, [html, path, workspace]);

  const restoreScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (scroller !== null) {
      const blocks = lineBlocks(scroller, workspace.documentText(path) ?? "");
      scroller.scrollTop = offsetForLine(blocks, workspace.readingLine(path));
      restoredTopRef.current = scroller.scrollTop;
    }
  }, [path, workspace]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller === null) {
      return;
    }
    restoreScroll();
    if (document.activeElement === document.body) {
      scroller.focus({ preventScroll: true });
    }
    return workspace.onReadingScroll((changed) => {
      if (changed === path) {
        restoreScroll();
      }
    });
  }, [path, workspace, restoreScroll]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller === null) {
      return;
    }
    const withFind = (run: () => void) => () => {
      workspace.leaveReading();
      run();
    };
    const view = () => workspace.editorView;
    return paneRegistry.register({
      kind: "editor",
      element: scroller,
      open: withFind(() => {
        const editor = view();
        if (editor !== null) {
          openEditorFind(editor);
        }
      }),
      next: withFind(() => {
        const editor = view();
        if (editor !== null) {
          stepEditorFind(editor, false);
        }
      }),
      previous: withFind(() => {
        const editor = view();
        if (editor !== null) {
          stepEditorFind(editor, true);
        }
      }),
      zoom: (action) => {
        void workspace.zoomEditorFont(action);
      },
    });
  }, [workspace]);

  const followLink = (event: MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as Element).closest("a[href]");
    if (anchor === null) {
      return;
    }
    event.preventDefault();
    if (event.button === 0) {
      workspace.followLink(path, anchor.getAttribute("href") ?? "");
    }
  };

  return (
    <div
      className="markdown-reading"
      ref={scrollerRef}
      tabIndex={-1}
      style={fontSize === undefined ? undefined : { fontSize }}
      onScroll={(event) => {
        const scroller = event.currentTarget;
        const restored = restoredTopRef.current;
        if (restored !== null && Math.abs(scroller.scrollTop - restored) < 1) {
          return;
        }
        restoredTopRef.current = null;
        const blocks = lineBlocks(scroller, workspace.documentText(path) ?? "");
        workspace.setReadingLine(path, lineForOffset(blocks, scroller.scrollTop));
      }}
    >
      <div
        className="md-body"
        onLoadCapture={() => {
          if (restoredTopRef.current !== null) {
            restoreScroll();
          }
        }}
        ref={bodyRef}
        onClick={followLink}
        onAuxClick={followLink}
        dangerouslySetInnerHTML={html}
      />
    </div>
  );
}
