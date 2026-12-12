interface BibClearInputButtonProps {
  readonly onClick: () => void;
}

export function BibClearInputButton({ onClick }: BibClearInputButtonProps) {
  return (
    <button
      type="button"
      className="bib-dialog__clear-input"
      aria-label="Clear input"
      title="Clear input"
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          d="M6 6l12 12M18 6 6 18"
        />
      </svg>
    </button>
  );
}
