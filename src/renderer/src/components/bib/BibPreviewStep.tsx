import type { ResolvedBibEntry } from "../../../../shared/api";
import { isValidBibKey } from "../../bib/bib-key";
import { DEFAULT_BIB_FILE } from "./bib-files";
import { BibClearInputButton } from "./BibClearInputButton";

interface BibPreviewStepProps {
  readonly entry: ResolvedBibEntry;
  readonly keyValue: string;
  readonly files: readonly string[];
  readonly file: string;
  readonly error: string | null;
  readonly onKeyChange: (key: string) => void;
  readonly onFileChange: (file: string) => void;
  readonly onClearInput: () => void;
}

export function BibPreviewStep({
  entry,
  keyValue,
  files,
  file,
  error,
  onKeyChange,
  onFileChange,
  onClearInput,
}: BibPreviewStepProps) {
  return (
    <div className="bib-dialog__step">
      <div className="bib-dialog__input">
        <pre className="bib-dialog__preview">{entry.bibtex}</pre>
        <BibClearInputButton onClick={onClearInput} />
      </div>
      <label className="bib-dialog__field">
        <span>Key</span>
        <input
          className="bib-dialog__control"
          aria-label="Citation key"
          spellCheck={false}
          autoComplete="off"
          value={keyValue}
          aria-invalid={!isValidBibKey(keyValue)}
          onChange={(event) => {
            onKeyChange(event.target.value.trim());
          }}
        />
      </label>
      {files.length > 1 && (
        <label className="bib-dialog__field">
          <span>File</span>
          <select
            className="bib-dialog__control"
            aria-label="Bibliography file"
            value={file}
            onChange={(event) => {
              onFileChange(event.target.value);
            }}
          >
            {files.map((path) => (
              <option key={path} value={path}>
                {path}
              </option>
            ))}
          </select>
        </label>
      )}
      {files.length === 0 && (
        <p className="bib-dialog__note">{DEFAULT_BIB_FILE} will be created.</p>
      )}
      {entry.duplicateOf !== undefined && (
        <p className="bib-dialog__warning" role="status">
          Similar to existing entry {entry.duplicateOf}.
        </p>
      )}
      {error !== null && (
        <p className="bib-dialog__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
