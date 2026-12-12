import { needsWholeFileChoice } from "../../../../shared/conflicts";
import { useGit, useGitSnapshot } from "../../git/git-context";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { conflictSummary } from "./change-format";
import { ConflictChoices } from "./ConflictChoices";
import { GitIcon } from "./GitIcons";

export function ConflictBar() {
  const git = useGit();
  const { busy } = useGitSnapshot();
  const workspace = useWorkspace();
  const { merging, activePath, conflicts, conflictCount, conflictPaths } = useWorkspaceSnapshot();
  const conflict = activePath === null ? undefined : conflicts.get(activePath);
  if (!merging || activePath === null || conflict === undefined) return null;

  if (needsWholeFileChoice(activePath, conflict)) {
    return (
      <div className="conflict-bar">
        <span className="conflict-bar__text">{conflictSummary(conflict.code)}</span>
        <ConflictChoices
          conflict={conflict}
          className="button"
          disabled={busy}
          onChoose={(choice) => {
            void git.resolveConflict(activePath, choice);
          }}
        />
      </div>
    );
  }

  if (conflictCount === null) {
    return (
      <div className="conflict-bar">
        <span className="conflict-bar__text">Resolve this file in a terminal</span>
      </div>
    );
  }

  if (conflictCount === 0) {
    return (
      <div className="conflict-bar">
        <span className="conflict-bar__text">No conflict markers left</span>
        <button
          type="button"
          className="button"
          disabled={busy || conflictPaths.has(activePath)}
          onClick={() => {
            void git.stage([activePath]);
          }}
        >
          Mark resolved
        </button>
      </div>
    );
  }

  return (
    <div className="conflict-bar">
      <span className="conflict-bar__text">
        {conflictCount} {conflictCount === 1 ? "conflict" : "conflicts"} left
      </span>
      <button
        type="button"
        className="tree__action"
        aria-label="Previous conflict"
        title="Previous conflict (Shift+F8)"
        onClick={() => {
          workspace.stepConflict("previous");
        }}
      >
        <GitIcon name="arrowUp" />
      </button>
      <button
        type="button"
        className="tree__action"
        aria-label="Next conflict"
        title="Next conflict (F8)"
        onClick={() => {
          workspace.stepConflict("next");
        }}
      >
        <GitIcon name="arrowDown" />
      </button>
    </div>
  );
}
