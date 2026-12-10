import type { KeyboardEvent } from "react";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { handleListKey } from "../popup/list-keys";
import { PopupPanel } from "../popup/PopupPanel";
import { commitTabSwitch } from "./commit-tab-switch";
import { TabSwitcherRow } from "./TabSwitcherRow";

interface TabSwitcherPopupProps {
  readonly onDismiss: () => void;
}

export function TabSwitcherPopup({ onDismiss }: TabSwitcherPopupProps) {
  const workspace = useWorkspace();
  const { tabSwitcher } = useWorkspaceSnapshot();

  if (tabSwitcher === null) {
    return null;
  }
  const { paths, index: active } = tabSwitcher;

  const highlight = (index: number) => {
    workspace.highlightTab(index);
  };

  const choose = (index: number) => {
    highlight(index);
    commitTabSwitch(workspace);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    handleListKey(event, {
      count: paths.length,
      active,
      onMove: highlight,
      onChoose: choose,
      onEscape: onDismiss,
      onTab: (backwards) => {
        workspace.stepTabSwitcher(backwards);
      },
    });
  };

  return (
    <PopupPanel
      label="Switch tab"
      closeLabel="Close tab switcher"
      divided
      onKeyDown={onKeyDown}
      onDismiss={onDismiss}
      footer={
        <span>
          release <kbd>Ctrl</kbd> to open
        </span>
      }
    >
      <div className="search-panel__results" role="listbox">
        {paths.map((path, index) => (
          <TabSwitcherRow
            key={path}
            path={path}
            selected={index === active}
            onHover={() => {
              highlight(index);
            }}
            onChoose={() => {
              choose(index);
            }}
          />
        ))}
      </div>
    </PopupPanel>
  );
}
