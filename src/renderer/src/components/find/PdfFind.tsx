import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import type { FindCount } from "../../find/find-count";
import { paneRegistry, type PaneKind } from "../../panes/pane-registry";
import type { PdfPreview } from "../../preview/pdf-preview";
import { FindBar } from "./FindBar";

interface PdfFindProps {
  readonly kind: PaneKind;
  readonly surfaceRef: RefObject<HTMLElement | null>;
  readonly previewRef: RefObject<PdfPreview | null>;
  readonly count: FindCount;
  readonly hasPdf: boolean;
}

function selectedLine(within: HTMLElement | null): string {
  const selection = window.getSelection();
  const text = selection?.toString().trim() ?? "";
  const inside = within?.contains(selection?.anchorNode ?? null) ?? false;
  return inside && !text.includes("\n") ? text : "";
}

export function PdfFind({ kind, surfaceRef, previewRef, count, hasPdf }: PdfFindProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);

  const search = (patch: {
    readonly text?: string;
    readonly caseSensitive?: boolean;
    readonly wholeWord?: boolean;
  }) => {
    previewRef.current?.find({ text, caseSensitive, wholeWord, ...patch });
  };

  const show = () => {
    if (!hasPdf) {
      return;
    }
    const seed = selectedLine(surfaceRef.current);
    if (seed !== "" && seed !== text) {
      setText(seed);
      search({ text: seed });
    } else if (!open) {
      search({});
    }
    setOpen(true);
    setFocusRequest((request) => request + 1);
  };

  const step = (previous: boolean) => {
    if (open) {
      previewRef.current?.findAgain(previous);
    } else {
      show();
    }
  };

  const onOpen = useEffectEvent(show);
  const onStep = useEffectEvent(step);

  useEffect(() => {
    const element = surfaceRef.current;
    if (element === null) {
      return;
    }
    return paneRegistry.register({
      kind,
      element,
      open: () => {
        onOpen();
      },
      next: () => {
        onStep(false);
      },
      previous: () => {
        onStep(true);
      },
      zoom: (action) => {
        previewRef.current?.zoom(action);
      },
    });
  }, [kind, surfaceRef, previewRef]);

  if (!open || !hasPdf) {
    return null;
  }

  return (
    <div className="pdf-find">
      <FindBar
        query={text}
        count={count}
        focusRequest={focusRequest}
        onQueryChange={(next) => {
          setText(next);
          search({ text: next });
        }}
        toggles={[
          {
            label: "Aa",
            title: "Match case",
            active: caseSensitive,
            onToggle: () => {
              setCaseSensitive(!caseSensitive);
              search({ caseSensitive: !caseSensitive });
            },
          },
          {
            label: "W",
            title: "Whole word",
            active: wholeWord,
            onToggle: () => {
              setWholeWord(!wholeWord);
              search({ wholeWord: !wholeWord });
            },
          },
        ]}
        onNext={() => {
          step(false);
        }}
        onPrevious={() => {
          step(true);
        }}
        onClose={() => {
          setOpen(false);
          setFocusRequest(0);
          previewRef.current?.closeFind();
          previewRef.current?.focus();
        }}
      />
    </div>
  );
}
