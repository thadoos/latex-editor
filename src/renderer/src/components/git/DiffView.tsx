import { MergeView, unifiedMergeView } from "@codemirror/merge";
import { EditorView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { decodeDiffKey, type GitDiffSides, type GitDiffTarget } from "../../../../shared/git";
import { diffExtensions } from "../../editor/diff-theme";
import { Segmented } from "../Segmented";
import { splitPath } from "./change-format";
import { diffHeader } from "./diff-header";

type DiffMode = "side-by-side" | "unified";

const MODES = [
  { value: "side-by-side", label: "Side by side" },
  { value: "unified", label: "Unified" },
] as const;

const COLLAPSE = { margin: 3, minSize: 6 } as const;

interface DiffViewProps {
  readonly targetKey: string;
  readonly hidden: boolean;
}

type Loaded =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "ready"; readonly sides: GitDiffSides };

function sameSides(a: GitDiffSides, b: GitDiffSides): boolean {
  return (
    a.original === b.original &&
    a.modified === b.modified &&
    a.binary === b.binary &&
    a.tooLarge === b.tooLarge
  );
}

function useDiffSides(target: GitDiffTarget | null): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });

  useEffect(() => {
    if (target === null) {
      return;
    }
    let live = true;
    const load = () => {
      window.latexApp.gitDiffSides(target).then(
        (sides) => {
          if (!live) return;
          setLoaded((current) =>
            current.status === "ready" && sameSides(current.sides, sides)
              ? current
              : { status: "ready", sides },
          );
        },
        (reason: unknown) => {
          if (live) {
            setLoaded({
              status: "error",
              message: reason instanceof Error ? reason.message : String(reason),
            });
          }
        },
      );
    };
    load();
    const unsubscribe =
      target.kind === "working" ? window.latexApp.onGitChanged(load) : () => undefined;
    return () => {
      live = false;
      unsubscribe();
    };
  }, [target]);

  return loaded;
}

interface DiffEditorsProps {
  readonly path: string;
  readonly sides: GitDiffSides;
  readonly mode: DiffMode;
  readonly hidden: boolean;
}

function DiffEditors({ path, sides, mode, hidden }: DiffEditorsProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const extensions = diffExtensions(path);
    if (mode === "side-by-side") {
      const view = new MergeView({
        a: { doc: sides.original, extensions },
        b: { doc: sides.modified, extensions },
        parent: host,
        gutter: true,
        highlightChanges: true,
        collapseUnchanged: COLLAPSE,
      });
      measureRef.current = () => {
        view.a.requestMeasure();
        view.b.requestMeasure();
      };
      return () => {
        measureRef.current = () => undefined;
        view.destroy();
      };
    }
    const view = new EditorView({
      doc: sides.modified,
      parent: host,
      extensions: [
        extensions,
        unifiedMergeView({
          original: sides.original,
          mergeControls: false,
          gutter: true,
          highlightChanges: true,
          collapseUnchanged: COLLAPSE,
        }),
      ],
    });
    measureRef.current = () => {
      view.requestMeasure();
    };
    return () => {
      measureRef.current = () => undefined;
      view.destroy();
    };
  }, [path, sides, mode]);

  useEffect(() => {
    if (!hidden) {
      measureRef.current();
    }
  }, [hidden]);

  return <div className="diff-view__editors" ref={hostRef} />;
}

export function DiffView({ targetKey, hidden }: DiffViewProps) {
  const [target] = useState(() => decodeDiffKey(targetKey));
  const [mode, setMode] = useState<DiffMode>("side-by-side");
  const loaded = useDiffSides(target);

  if (target === null) {
    return null;
  }

  const { path, label } = diffHeader(target);
  const { name, dir } = splitPath(path);
  const sides = loaded.status === "ready" ? loaded.sides : null;
  const showEditors = sides !== null && !sides.binary && !sides.tooLarge;
  const placeholder =
    loaded.status === "error"
      ? loaded.message
      : sides?.binary === true
        ? "Binary file not shown"
        : sides?.tooLarge === true
          ? "File too large to diff"
          : null;

  return (
    <div className="diff-view" hidden={hidden}>
      <div className="diff-view__header">
        <span className="diff-view__path" title={path}>
          <span className="diff-view__name">{name}</span>
          {dir !== "" && <span className="diff-view__dir">{dir}</span>}
        </span>
        <span className="diff-view__label">{label}</span>
        <Segmented label="Diff layout" value={mode} options={MODES} onChange={setMode} />
      </div>
      <div className="diff-view__body">
        {showEditors && <DiffEditors path={path} sides={sides} mode={mode} hidden={hidden} />}
        {placeholder !== null && (
          <p
            className={`diff-view__note ${loaded.status === "error" ? "diff-view__note--error" : ""}`}
          >
            {placeholder}
          </p>
        )}
      </div>
    </div>
  );
}
