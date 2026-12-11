import { useRef, useState, type KeyboardEvent } from "react";
import type { GitChange } from "../../../../shared/git";
import { useGitSnapshot } from "../../git/git-context";
import { CommitPanel } from "./CommitPanel";
import { commitButtonLabel, commitPanelTitle } from "./commit-format";
import { GitIcon } from "./GitIcons";

interface CommitBoxProps {
  readonly staged: readonly GitChange[];
}

export function CommitBox({ staged }: CommitBoxProps) {
  const { commitDraft } = useGitSnapshot();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const stagedCount = staged.length;
  const hasDraft = commitDraft.trim() !== "";
  const mac = window.latexApp.platform === "darwin";
  const shortcut = mac ? "Cmd+Enter" : "Ctrl+Enter";

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (stagedCount > 0) {
        setOpen(true);
      }
    }
  };

  const title =
    stagedCount === 0
      ? "Stage changes to commit"
      : `${commitPanelTitle(stagedCount)} (${shortcut})${hasDraft ? " - draft saved" : ""}`;

  return (
    <div className="scm-commit">
      <button
        ref={buttonRef}
        type="button"
        className="button button--primary scm-commit__button"
        disabled={stagedCount === 0}
        title={title}
        aria-haspopup="dialog"
        onKeyDown={onKeyDown}
        onClick={() => {
          setOpen(true);
        }}
      >
        <GitIcon name="check" size={14} />
        {commitButtonLabel(stagedCount)}
        {hasDraft && <span className="scm-commit__draft" role="img" aria-label="Draft saved" />}
      </button>
      {open && (
        <CommitPanel
          staged={staged}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
