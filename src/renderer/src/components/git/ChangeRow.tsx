import { useRef, useState } from "react";
import { needsWholeFileChoice } from "../../../../shared/conflicts";
import {
  encodeDiffKey,
  type GitChange,
  type GitConflict,
  type GitConflictChoice,
} from "../../../../shared/git";
import { isOpenable } from "../../workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { FileIcon } from "../FileIcon";
import { opensInEditor, splitPath, statusLabel, statusLetter } from "./change-format";
import { ConflictChoices } from "./ConflictChoices";
import { FloatingMenu } from "./FloatingMenu";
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

interface ResolveMenuProps {
  readonly conflict: GitConflict;
  readonly onChoose: (choice: GitConflictChoice) => void;
}

function ResolveMenu({ conflict, onChoose }: ResolveMenuProps) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="tree__action"
        aria-label="Resolve"
        title="Resolve"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(!open);
        }}
      >
        <GitIcon name="check" />
      </button>
      {open && (
        <FloatingMenu
          anchorRef={anchorRef}
          align="end"
          width={190}
          label="Resolve conflict"
          role="menu"
          onClose={close}
        >
          <ConflictChoices
            conflict={conflict}
            className="menu__item scm-menu-item"
            role="menuitem"
            onChoose={(choice) => {
              close();
              onChoose(choice);
            }}
          />
        </FloatingMenu>
      )}
    </>
  );
}

interface ChangeRowProps {
  readonly change: GitChange;
  readonly staged: boolean;
  readonly onStage?: ((path: string) => void) | undefined;
  readonly onUnstage?: ((path: string) => void) | undefined;
  readonly onDiscard?: ((path: string) => void) | undefined;
  readonly onResolve?: ((path: string, choice: GitConflictChoice) => void) | undefined;
}

export function ChangeRow({
  change,
  staged,
  onStage,
  onUnstage,
  onDiscard,
  onResolve,
}: ChangeRowProps) {
  const workspace = useWorkspace();
  const { activePath, merging } = useWorkspaceSnapshot();
  const [confirming, setConfirming] = useState(false);
  const { name, dir } = splitPath(change.path);
  const target = {
    kind: "working",
    path: change.path,
    originalPath: change.originalPath,
    staged,
  } as const;
  const inEditor = opensInEditor(change, merging);
  const active = activePath === (inEditor ? change.path : encodeDiffKey(target));
  const open = (mode: "preview" | "permanent") => {
    if (inEditor) {
      void workspace.openFile(change.path, mode);
    } else {
      workspace.openDiff(target, mode);
    }
  };
  const deletes = change.kind === "untracked";
  const discardVerb = deletes ? "Delete" : "Discard";
  const canOpen = change.kind !== "deleted" && isOpenable(change.path);
  const tooltip = [
    change.originalPath === null ? change.path : `${change.originalPath} → ${change.path}`,
    statusLabel(change.kind),
    ...(change.conflict?.resolution === "terminal" ? ["Resolve in a terminal"] : []),
  ].join("\n");
  const wholeFile =
    change.conflict !== undefined && needsWholeFileChoice(change.path, change.conflict)
      ? change.conflict
      : null;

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
            open("preview");
          }}
          onDoubleClick={() => {
            open("permanent");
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
            {wholeFile !== null && onResolve !== undefined && (
              <ResolveMenu
                conflict={wholeFile}
                onChoose={(choice) => {
                  onResolve(change.path, choice);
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
