interface BibAddedNoticeProps {
  readonly addedKey: string;
  readonly canInsert: boolean;
  readonly onInsert: () => void;
}

export function BibAddedNotice({ addedKey, canInsert, onInsert }: BibAddedNoticeProps) {
  return (
    <div className="bib-dialog__added" role="status">
      <span className="bib-dialog__added-text">Added {addedKey}</span>
      <button
        type="button"
        className="bib-dialog__added-action"
        disabled={!canInsert}
        title={canInsert ? undefined : "Open a file to insert a citation"}
        onClick={onInsert}
      >
        Insert \cite
      </button>
    </div>
  );
}
