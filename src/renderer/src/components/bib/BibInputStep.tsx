import type { KeyboardEvent } from "react";
import { BibClearInputButton } from "./BibClearInputButton";

interface BibInputStepProps {
  readonly input: string;
  readonly resolving: boolean;
  readonly error: string | null;
  readonly onChange: (input: string) => void;
  readonly onClearInput: () => void;
  readonly onResolve: () => void;
}

export function BibInputStep({
  input,
  resolving,
  error,
  onChange,
  onClearInput,
  onResolve,
}: BibInputStepProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      onResolve();
    }
  };

  return (
    <div className="bib-dialog__step">
      <div className="bib-dialog__input">
        <textarea
          className="bib-dialog__textarea"
          aria-label="Entry source"
          placeholder="DOI, arXiv ID or URL, or paste BibTeX"
          rows={5}
          spellCheck={false}
          autoFocus
          value={input}
          readOnly={resolving}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {input !== "" && <BibClearInputButton onClick={onClearInput} />}
      </div>
      {error !== null && (
        <p className="dialog__error" role="alert">
          {error}
        </p>
      )}
      <div className="bib-dialog__row">
        <button
          type="button"
          className="button button--primary"
          disabled={resolving || input.trim() === ""}
          onClick={onResolve}
        >
          {resolving ? "Resolving..." : "Resolve"}
        </button>
        <span className="dialog__hint">Cmd/Ctrl+Enter</span>
      </div>
    </div>
  );
}
