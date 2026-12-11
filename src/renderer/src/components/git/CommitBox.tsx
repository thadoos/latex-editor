import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useGit } from "../../git/git-context";
import { useWorkspace } from "../../workspace/workspace-context";
import { canCommit } from "./change-format";
import { GitIcon } from "./GitIcons";

const MAX_HEIGHT = 140;

interface CommitBoxProps {
  readonly stagedCount: number;
  readonly busy: boolean;
}

export function CommitBox({ stagedCount, busy }: CommitBoxProps) {
  const git = useGit();
  const workspace = useWorkspace();
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mac = window.latexApp.platform === "darwin";
  const shortcut = mac ? "Cmd+Enter" : "Ctrl+Enter";
  const ready = canCommit({ stagedCount, message }) && !busy && !committing;

  useLayoutEffect(() => {
    const element = textareaRef.current;
    if (element === null) {
      return;
    }
    element.style.height = "auto";
    element.style.height = `${String(Math.min(element.scrollHeight, MAX_HEIGHT))}px`;
  }, [message]);

  const submit = async () => {
    if (!ready) {
      return;
    }
    setCommitting(true);
    try {
      const saved = await workspace.saveAll();
      if (!saved) {
        setNotice("Resolve save conflicts before committing");
        return;
      }
      setNotice(null);
      if (await git.commit(message)) {
        setMessage("");
      }
    } finally {
      setCommitting(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className="scm-commit">
      <textarea
        ref={textareaRef}
        className="scm-commit__message"
        rows={2}
        value={message}
        placeholder={`Message (${shortcut} to commit)`}
        aria-label="Commit message"
        spellCheck
        onChange={(event) => {
          setMessage(event.target.value);
          setNotice(null);
        }}
        onKeyDown={onKeyDown}
      />
      {notice !== null && (
        <p className="scm-commit__notice" role="alert">
          {notice}
        </p>
      )}
      <button
        type="button"
        className="button button--primary scm-commit__button"
        disabled={!ready}
        title={
          stagedCount === 0
            ? "Stage changes to commit"
            : `Commit ${String(stagedCount)} staged ${stagedCount === 1 ? "file" : "files"} (${shortcut})`
        }
        onClick={() => {
          void submit();
        }}
      >
        <GitIcon name="check" size={14} />
        Commit
        {stagedCount > 0 && ` (${String(stagedCount)})`}
      </button>
    </div>
  );
}
