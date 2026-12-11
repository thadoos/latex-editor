import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { GitChange } from "../../../../shared/git";
import { useGit, useGitSnapshot } from "../../git/git-context";
import { useWorkspace } from "../../workspace/workspace-context";
import { useModalFocus } from "../use-modal-focus";
import { canCommit, splitPath, statusLabel, statusLetter } from "./change-format";
import {
  STAGED_PREVIEW_LIMIT,
  SUMMARY_SOFT_LIMIT,
  commitPanelTitle,
  summariseStaged,
  summaryTooLong,
} from "./commit-format";
import { GitIcon } from "./GitIcons";

const FOCUSABLE = "button:not(:disabled), textarea:not(:disabled), [href], input:not(:disabled)";

interface CommitPanelProps {
  readonly staged: readonly GitChange[];
  readonly onClose: () => void;
}

export function CommitPanel({ staged, onClose }: CommitPanelProps) {
  const git = useGit();
  const workspace = useWorkspace();
  const { commitDraft, error, busy } = useGitSnapshot();
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const titleId = useId();
  const hintId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mac = window.latexApp.platform === "darwin";
  const shortcut = mac ? "Cmd+Enter" : "Ctrl+Enter";
  const stagedCount = staged.length;
  const ready = canCommit({ stagedCount, message: commitDraft }) && !busy && !running;
  const longSummary = summaryTooLong(commitDraft);
  const summary = summariseStaged(staged, STAGED_PREVIEW_LIMIT);
  const shownError = failed ? error : null;

  const close = () => {
    if (running) {
      return;
    }
    if (failed) {
      git.dismissError();
    }
    onClose();
  };

  const panelRef = useModalFocus(close);

  useEffect(() => {
    const element = textareaRef.current;
    if (element === null) {
      return;
    }
    element.focus();
    const end = element.value.length;
    element.setSelectionRange(end, end);
    element.scrollTop = element.scrollHeight;
  }, []);

  useLayoutEffect(() => {
    const element = textareaRef.current;
    if (element === null) {
      return;
    }
    element.style.height = "auto";
    element.style.height = `${String(element.scrollHeight)}px`;
    if (document.activeElement === element && element.selectionEnd === element.value.length) {
      element.scrollTop = element.scrollHeight;
    }
  }, [commitDraft]);

  const submit = async () => {
    if (!ready) {
      return;
    }
    setRunning(true);
    setNotice(null);
    setFailed(false);
    try {
      const saved = await workspace.saveAll();
      if (!saved) {
        setNotice("Resolve save conflicts before committing");
        return;
      }
      if (await git.commit(commitDraft)) {
        onClose();
      } else {
        setFailed(true);
      }
    } finally {
      setRunning(false);
    }
  };

  const trapTab = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") {
      return;
    }
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items[items.length - 1];
    if (first === undefined || last === undefined) {
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === event.currentTarget)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onTextKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div
      className="search-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          close();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="search-panel commit-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={trapTab}
      >
        <div className="search-panel__header">
          <h2 id={titleId} className="search-panel__title">
            {commitPanelTitle(stagedCount)}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close commit panel"
            tabIndex={-1}
            onClick={close}
          >
            ✕
          </button>
        </div>
        <div className="commit-panel__body">
          <textarea
            ref={textareaRef}
            className="commit-panel__message"
            rows={3}
            value={commitDraft}
            placeholder="Message (first line is the summary)"
            aria-label="Commit message"
            aria-describedby={longSummary ? hintId : undefined}
            readOnly={running}
            spellCheck
            onChange={(event) => {
              git.setCommitDraft(event.target.value);
              setNotice(null);
            }}
            onKeyDown={onTextKeyDown}
          />
          {longSummary && (
            <p id={hintId} className="commit-panel__hint">
              Summary line is over {SUMMARY_SOFT_LIMIT} characters. Consider shortening it.
            </p>
          )}
          {(notice ?? shownError) !== null && (
            <p className="commit-panel__error" role="alert">
              {notice ?? shownError}
            </p>
          )}
          <ul className="commit-panel__files" aria-label="Staged files">
            {summary.shown.map((change) => {
              const { name, dir } = splitPath(change.path);
              return (
                <li
                  key={`${change.originalPath ?? ""}>${change.path}`}
                  className="commit-panel__file"
                >
                  <span
                    className={`scm-badge scm-badge--${change.kind}`}
                    title={statusLabel(change.kind)}
                    aria-label={statusLabel(change.kind)}
                  >
                    {statusLetter(change.kind)}
                  </span>
                  <span className="commit-panel__name">{name}</span>
                  {dir !== "" && <span className="commit-panel__dir">{dir}</span>}
                </li>
              );
            })}
            {summary.more > 0 && <li className="commit-panel__more">+{summary.more} more</li>}
          </ul>
        </div>
        <div className="commit-panel__footer">
          <button type="button" className="text-button" disabled={running} onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="button button--primary commit-panel__commit"
            disabled={!ready}
            onClick={() => {
              void submit();
            }}
          >
            {running ? <GitIcon name="spinner" className="scm-spin" /> : null}
            Commit
            <span className="commit-panel__shortcut">{shortcut}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
