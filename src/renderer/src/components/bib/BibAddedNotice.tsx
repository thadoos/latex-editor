interface BibAddedNoticeProps {
  readonly addedKey: string;
  readonly canInsert: boolean;
  readonly onInsert: () => void;
}

export function BibAddedNotice({ addedKey, canInsert, onInsert }: BibAddedNoticeProps) {
  return (
    <div className="bib-dialog__added" role="status">
      <span>Added {addedKey}</span>
      <button
        type="button"
        className="button"
        disabled={!canInsert}
        title={canInsert ? undefined : "Open a file to insert a citation"}
        onClick={onInsert}
      >
        Insert \cite
      </button>
    </div>
  );
}
