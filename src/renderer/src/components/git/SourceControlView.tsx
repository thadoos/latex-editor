import { useEffect, useState } from "react";
import { useGit, useGitSnapshot } from "../../git/git-context";
import type { GitSegment } from "../../git/git-store";
import { Dialog } from "../Dialog";
import { Segmented } from "../Segmented";
import { BranchPicker } from "./BranchPicker";
import { ChangeRow } from "./ChangeRow";
import { ChangeSection } from "./ChangeSection";
import { CommitBox } from "./CommitBox";
import { GitEmptyState } from "./GitEmptyState";
import { GitIcon, type GitIconName } from "./GitIcons";
import { HistoryView } from "./HistoryView";
import { SyncButton } from "./SyncButton";

const SEGMENTS = [
  { value: "changes", label: "Changes" },
  { value: "history", label: "History" },
] as const;

interface IconActionProps {
  readonly label: string;
  readonly icon: GitIconName;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

function IconAction({ label, icon, disabled = false, onClick }: IconActionProps) {
  return (
    <button
      type="button"
      className="tree__action"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <GitIcon name={icon} />
    </button>
  );
}

export function SourceControlView() {
  const git = useGit();
  const { state, busy, error, segment } = useGitSnapshot();
  const [confirmingDiscardAll, setConfirmingDiscardAll] = useState(false);
  const isRepo = state?.kind === "repo";

  useEffect(() => {
    if (isRepo) void git.loadRemotes();
  }, [git, isRepo]);

  if (state === null) {
    return <div className="scm" aria-busy="true" />;
  }

  if (state.kind === "git-missing") {
    return (
      <div className="scm">
        <GitEmptyState
          icon="commit"
          title="Git is not installed"
          hint="Install Git and restart the app to track changes in this project."
        />
      </div>
    );
  }

  if (state.kind === "no-repo") {
    return (
      <div className="scm">
        {error !== null && <ErrorBanner message={error} />}
        <GitEmptyState
          icon="branch"
          title="No repository yet"
          hint="Track changes and save versions of this project with Git."
        >
          <button
            type="button"
            className="button button--primary scm-empty__action"
            disabled={busy}
            onClick={() => {
              void git.init();
            }}
          >
            Initialize repository
          </button>
        </GitEmptyState>
      </div>
    );
  }

  const { status } = state;
  const unstagedPaths = status.unstaged.map((change) => change.path);
  const untrackedCount = status.unstaged.filter((change) => change.kind === "untracked").length;
  const clean = status.staged.length === 0 && status.unstaged.length === 0;

  return (
    <div className="scm">
      <div className="scm-header">
        <BranchPicker current={status.branch} />
        <SyncButton
          branch={status.branch}
          hasCommits={status.hasCommits}
          upstream={status.upstream}
          ahead={status.ahead}
          behind={status.behind}
        />
        <button
          type="button"
          className="tree__action"
          aria-label="Refresh"
          title="Refresh"
          onClick={() => {
            void git.refresh();
          }}
        >
          <GitIcon name="refresh" />
        </button>
      </div>
      <div className="scm-switch">
        <Segmented
          label="Source control view"
          value={segment}
          options={SEGMENTS}
          onChange={(next: GitSegment) => {
            void git.setSegment(next);
          }}
        />
      </div>
      {error !== null && <ErrorBanner message={error} />}
      {segment === "history" ? (
        <HistoryView />
      ) : (
        <>
          <CommitBox stagedCount={status.staged.length} busy={busy} />
          {clean && (
            <GitEmptyState
              icon="check"
              title="No changes"
              hint="Edits you make show up here, ready to stage and commit."
            />
          )}
          {status.staged.length > 0 && (
            <ChangeSection
              title="Staged Changes"
              count={status.staged.length}
              actions={
                <IconAction
                  label="Unstage all"
                  icon="minus"
                  onClick={() => {
                    void git.unstageAll();
                  }}
                />
              }
            >
              {status.staged.map((change) => (
                <ChangeRow
                  key={`${change.originalPath ?? ""}>${change.path}`}
                  change={change}
                  staged
                  onStage={(path) => void git.stage([path])}
                  onUnstage={(path) => void git.unstage([path])}
                  onDiscard={(path) => void git.discard([path])}
                />
              ))}
            </ChangeSection>
          )}
          {status.unstaged.length > 0 && (
            <ChangeSection
              title="Changes"
              count={status.unstaged.length}
              actions={
                <>
                  <IconAction
                    label="Discard all changes"
                    icon="discard"
                    onClick={() => {
                      setConfirmingDiscardAll(true);
                    }}
                  />
                  <IconAction
                    label="Stage all changes"
                    icon="plus"
                    onClick={() => {
                      void git.stageAll();
                    }}
                  />
                </>
              }
            >
              {status.unstaged.map((change) => (
                <ChangeRow
                  key={`${change.originalPath ?? ""}>${change.path}`}
                  change={change}
                  staged={false}
                  onStage={(path) => void git.stage([path])}
                  onUnstage={(path) => void git.unstage([path])}
                  onDiscard={(path) => void git.discard([path])}
                />
              ))}
            </ChangeSection>
          )}
        </>
      )}
      {confirmingDiscardAll && (
        <Dialog
          title="Discard all changes"
          onClose={() => {
            setConfirmingDiscardAll(false);
          }}
          footer={
            <>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setConfirmingDiscardAll(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => {
                  setConfirmingDiscardAll(false);
                  void git.discard(unstagedPaths);
                }}
              >
                Discard
              </button>
            </>
          }
        >
          <p>
            Discard unstaged changes in {unstagedPaths.length}{" "}
            {unstagedPaths.length === 1 ? "file" : "files"}? This cannot be undone.
          </p>
          {untrackedCount > 0 && (
            <p className="dialog__hint">
              {untrackedCount} untracked {untrackedCount === 1 ? "file" : "files"} will be deleted.
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}

function ErrorBanner({ message }: { readonly message: string }) {
  const git = useGit();
  return (
    <div className="error-banner scm-error" role="alert">
      <span className="scm-error__text">{message}</span>
      <button
        type="button"
        className="tree__action"
        aria-label="Dismiss error"
        title="Dismiss"
        onClick={() => {
          git.dismissError();
        }}
      >
        <GitIcon name="close" />
      </button>
    </div>
  );
}
