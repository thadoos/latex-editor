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
import { BackupNotice, MergeBanner } from "./MergeBanner";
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

  if (state.kind === "untrusted") {
    return (
      <div className="scm">
        {error !== null && <ErrorBanner message={error} />}
        <GitEmptyState
          icon="branch"
          title="Source control is off"
          hint="This folder's git settings can run programs on your computer. Trust it only if you know where it came from."
        >
          <button
            type="button"
            className="button button--primary scm-empty__action"
            disabled={busy}
            onClick={() => {
              void git.trust();
            }}
          >
            Trust this folder
          </button>
        </GitEmptyState>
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
  const { merging } = status;
  const conflicted = status.unstaged.filter((change) => change.kind === "conflicted");
  const unstaged = status.unstaged.filter((change) => change.kind !== "conflicted");
  const unstagedPaths = unstaged.map((change) => change.path);
  const untrackedCount = unstaged.filter((change) => change.kind === "untracked").length;
  const stage = (path: string) => void git.stage([path]);
  const unstage = (path: string) => void git.unstage([path]);
  const discard = (path: string) => void git.discard([path]);
  const clean = status.staged.length === 0 && status.unstaged.length === 0;

  return (
    <div className="scm">
      <div className="scm-header">
        <BranchPicker current={status.branch} merging={merging} />
        <SyncButton
          branch={status.branch}
          hasCommits={status.hasCommits}
          upstream={status.upstream}
          ahead={status.ahead}
          behind={status.behind}
          merging={merging}
        />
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
          <BackupNotice merging={merging} />
          {merging ? (
            <MergeBanner conflicted={conflicted.length} unresolved={status.unresolved} />
          ) : (
            <CommitBox staged={status.staged} />
          )}
          {clean && !merging && (
            <GitEmptyState
              icon="check"
              title="No changes"
              hint="Edits you make show up here, ready to stage and commit."
            />
          )}
          {conflicted.length > 0 && (
            <ChangeSection title="Conflicts" count={conflicted.length} actions={null}>
              {conflicted.map((change) => (
                <ChangeRow
                  key={change.path}
                  change={change}
                  staged={false}
                  onStage={change.conflict?.resolution === "markers" ? stage : undefined}
                  onResolve={
                    merging ? (path, choice) => void git.resolveConflict(path, choice) : undefined
                  }
                />
              ))}
            </ChangeSection>
          )}
          {status.staged.length > 0 && (
            <ChangeSection
              title="Staged Changes"
              count={status.staged.length}
              actions={
                !merging && (
                  <IconAction
                    label="Unstage all"
                    icon="minus"
                    onClick={() => {
                      void git.unstageAll();
                    }}
                  />
                )
              }
            >
              {status.staged.map((change) => (
                <ChangeRow
                  key={`${change.originalPath ?? ""}>${change.path}`}
                  change={change}
                  staged
                  onUnstage={merging ? undefined : unstage}
                />
              ))}
            </ChangeSection>
          )}
          {unstaged.length > 0 && (
            <ChangeSection
              title="Changes"
              count={unstaged.length}
              actions={
                <>
                  {!merging && (
                    <IconAction
                      label="Discard all changes"
                      icon="discard"
                      onClick={() => {
                        setConfirmingDiscardAll(true);
                      }}
                    />
                  )}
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
              {unstaged.map((change) => (
                <ChangeRow
                  key={`${change.originalPath ?? ""}>${change.path}`}
                  change={change}
                  staged={false}
                  onStage={stage}
                  onDiscard={discard}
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
