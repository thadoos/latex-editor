import type { Workspace, WorkspaceSnapshot } from "../workspace/workspace";

interface SwitcherWorkspace {
  readonly getSnapshot: () => Pick<WorkspaceSnapshot, "dialog">;
  readonly stepTabSwitcher: Workspace["stepTabSwitcher"];
  readonly setDialog: Workspace["setDialog"];
}

interface SwitcherKeyOptions {
  readonly isBlocked: () => boolean;
  readonly commit: () => void;
}

export function attachTabSwitcherKeys(
  target: EventTarget,
  workspace: SwitcherWorkspace,
  { isBlocked, commit }: SwitcherKeyOptions,
): () => void {
  const isOpen = () => workspace.getSnapshot().dialog === "tab-switcher";

  const onKeyDown = (event: Event) => {
    const { key, ctrlKey, metaKey, altKey, shiftKey } = event as KeyboardEvent;
    if (key !== "Tab" || !ctrlKey || metaKey || altKey) {
      return;
    }
    if (!isOpen() && (workspace.getSnapshot().dialog !== null || isBlocked())) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    workspace.stepTabSwitcher(shiftKey);
  };
  const onKeyUp = (event: Event) => {
    const { key, ctrlKey } = event as KeyboardEvent;
    if (key === "Control" && !ctrlKey && isOpen()) {
      commit();
    }
  };
  const onBlur = () => {
    if (isOpen()) {
      workspace.setDialog(null);
    }
  };

  target.addEventListener("keydown", onKeyDown, { capture: true });
  target.addEventListener("keyup", onKeyUp, { capture: true });
  target.addEventListener("blur", onBlur);
  return () => {
    target.removeEventListener("keydown", onKeyDown, { capture: true });
    target.removeEventListener("keyup", onKeyUp, { capture: true });
    target.removeEventListener("blur", onBlur);
  };
}
