import { useState } from "react";
import { encodeDiffKey, type GitChange } from "../../../../shared/git";
import { isOpenable } from "../../workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { FileIcon } from "../FileIcon";
import { splitPath, statusLabel, statusLetter } from "./change-format";
import { GitIcon, type GitIconName } from "./GitIcons";

interface RowButtonProps {
  readonly label: string;
  readonly icon: GitIconName;
  readonly danger?: boolean;
  readonly onClick: () => void;
}

function RowButton({ label, icon, danger = false, onClick }: RowButtonProps) {
  return (
    <button
      type="button"
      className={`tree__action ${danger ? "tree__action--danger" : ""}`}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <GitIcon name={icon} />
    </button>
  );
}

interface ChangeRowProps {
  readonly change: GitChange;
  readonly staged: boolean;
  readonly onStage?: ((path: string) => void) | undefined;
  readonly onUnstage?: ((path: string) => void) | undefined;
  readonly onDiscard?: ((path: string) => void) | undefined;
}

export function ChangeRow({ change, staged, onStage, onUnstage, onDiscard }: ChangeRowProps) {
  const workspace = useWorkspace();
  const { activePath } = useWorkspaceSnapshot();
  const [confirming, setConfirming] = useState(false);
  const { name, dir } = splitPath(change.path);
  const target = {
    kind: "working",
    path: change.path,
    originalPath: change.originalPath,
    staged,
  } as const;
  const active = activePath === encodeDiffKey(target);
  const deletes = change.kind === "untracked";
  const discardVerb = deletes ? "Delete" : "Discard";
  const canOpen = change.kind !== "deleted" && isOpenable(change.path);
  const tooltip = [
    change.originalPath === null ? change.path : `${change.originalPath} → ${change.path}`,
    statusLabel(change.kind),
  ].join("\n");

  return (
    <li
      onKeyDown={(event) => {
        if (event.key === "Escape" && confirming) {
          event.stopPropagation();
          setConfirming(false);
        }
      }}
    >
      <div
        className={[
          "tree__row",
          "scm-row",
          active ? "tree__row--active" : "",
          confirming ? "scm-row--confirming" : "",
        ].join(" ")}
      >
        <button
          type="button"
          className="tree__main scm-row__main"
          title={tooltip}
          onClick={() => {
            workspace.openDiff(target, "preview");
          }}
          onDoubleClick={() => {
            workspace.openDiff(target, "permanent");
          }}
        >
          <FileIcon path={change.path} kind="file" />
          <span
            className={`tree__name scm-row__name ${change.kind === "deleted" ? "scm-row__name--deleted" : ""}`}
          >
            {name}
          </span>
          {dir !== "" && <span className="scm-row__dir">{dir}</span>}
        </button>
        {confirming ? (
          <div className="scm-row__confirm" role="group" aria-label={`${discardVerb} ${name}?`}>
            <span className="scm-row__confirm-text">{discardVerb}?</span>
            <RowButton
              label={`Confirm ${discardVerb.toLowerCase()} ${name}`}
              icon="check"
              danger
              onClick={() => {
                setConfirming(false);
                onDiscard?.(change.path);
              }}
            />
            <RowButton
              label="Cancel"
              icon="close"
              onClick={() => {
                setConfirming(false);
              }}
            />
          </div>
        ) : (
          <div className="tree__actions scm-row__actions">
            {canOpen && (
              <RowButton
                label="Open file"
                icon="openFile"
                onClick={() => {
                  void workspace.openFile(change.path, "permanent");
                }}
              />
            )}
            {onDiscard !== undefined && (
              <RowButton
                label={`${discardVerb} changes`}
                icon="discard"
                onClick={() => {
                  setConfirming(true);
                }}
              />
            )}
            {onUnstage !== undefined && (
              <RowButton
                label="Unstage changes"
                icon="minus"
                onClick={() => {
                  onUnstage(change.path);
                }}
              />
            )}
            {onStage !== undefined && (
              <RowButton
                label={change.kind === "conflicted" ? "Mark resolved" : "Stage changes"}
                icon="plus"
                onClick={() => {
                  onStage(change.path);
                }}
              />
            )}
          </div>
        )}
        <span
          className={`scm-badge scm-badge--${change.kind}`}
          title={statusLabel(change.kind)}
          aria-label={statusLabel(change.kind)}
        >
          {statusLetter(change.kind)}
        </span>
      </div>
    </li>
  );
}
