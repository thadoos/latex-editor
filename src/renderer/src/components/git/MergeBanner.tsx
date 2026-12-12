import { useState } from "react";
import { useGit, useGitSnapshot } from "../../git/git-context";
import { Dialog } from "../Dialog";
import { GitIcon } from "./GitIcons";

interface MergeBannerProps {
  readonly conflicted: number;
  readonly unresolved: number;
}

function countFiles(count: number): string {
  return `${String(count)} ${count === 1 ? "file" : "files"}`;
}

export function MergeBanner({ conflicted, unresolved }: MergeBannerProps) {
  const git = useGit();
  const { busy } = useGitSnapshot();
  const [confirmingAbort, setConfirmingAbort] = useState(false);
  const outside = unresolved - conflicted;
  const close = () => {
    setConfirmingAbort(false);
  };

  return (
    <div className="scm-merge">
      <span className="scm-merge__title">Merge in progress</span>
      <span className="scm-merge__text">
        {unresolved > 0 ? `${countFiles(unresolved)} to resolve` : "Ready to finish"}
      </span>
      {outside > 0 && (
        <span className="scm-merge__text">
          {outside} conflicted {outside === 1 ? "file is" : "files are"} outside this project
          folder. Resolve them in a terminal, or abort.
        </span>
      )}
      <div className="scm-merge__actions">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => {
            setConfirmingAbort(true);
          }}
        >
          Abort
        </button>
        <button
          type="button"
          className="button button--primary scm-commit__button"
          disabled={busy || unresolved > 0}
          onClick={() => {
            void git.finishMerge();
          }}
        >
          Finish merge
        </button>
      </div>
      {confirmingAbort && (
        <Dialog
          title="Abort merge"
          onClose={close}
          footer={
            <>
              <button type="button" className="button" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => {
                  close();
                  void git.abortMerge();
                }}
              >
                Abort
              </button>
            </>
          }
        >
          <p>
            Go back to how things were before the merge? Staged and resolved changes are discarded.
            A backup of your files is saved first.
          </p>
        </Dialog>
      )}
    </div>
  );
}

export function BackupNotice({ merging }: { readonly merging: boolean }) {
  const git = useGit();
  const { backupNotice } = useGitSnapshot();
  if (!backupNotice) return null;

  return (
    <div className="scm-merge" role="status">
      <span className="scm-merge__text">
        {merging ? "A backup was saved." : "Merge aborted. A backup was saved."}
      </span>
      <div className="scm-merge__actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            void git.showBackup();
          }}
        >
          Show backup
        </button>
        <button
          type="button"
          className="tree__action"
          aria-label="Dismiss"
          title="Dismiss"
          onClick={() => {
            git.dismissBackupNotice();
          }}
        >
          <GitIcon name="close" />
        </button>
      </div>
    </div>
  );
}
