import { useState, type KeyboardEvent } from "react";
import { availableActions, type PaletteAction } from "../../commands/actions";
import { settingDefinitions, type SettingId } from "../../settings/definitions";
import { useSettingActions } from "../../settings/use-setting-actions";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { handleListKey } from "../popup/list-keys";
import { PopupPanel } from "../popup/PopupPanel";
import { PaletteResults } from "./PaletteResults";
import { optionGroups, rootGroups } from "./palette-groups";

interface CommandPaletteProps {
  readonly onDismiss: () => void;
}

export function CommandPalette({ onDismiss }: CommandPaletteProps) {
  const workspace = useWorkspace();
  const snapshot = useWorkspaceSnapshot();
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const [settingId, setSettingId] = useState<SettingId | null>(null);
  const { platform } = window.latexApp;
  const settings = settingDefinitions(platform);
  const settingActions = useSettingActions();
  const setting = settings.find((definition) => definition.id === settingId) ?? null;

  const changeQuery = (next: string) => {
    setQuery(next);
    setHighlighted(0);
  };

  const showSetting = (next: SettingId | null) => {
    setSettingId(next);
    changeQuery("");
  };

  const runAction = (action: PaletteAction) => {
    onDismiss();
    action.run(workspace);
  };

  const groups =
    setting === null
      ? rootGroups({
          query,
          actions: availableActions(snapshot, platform),
          settings,
          current: snapshot.settings,
          onAction: runAction,
          onSetting: (next) => {
            showSetting(next.id);
          },
        })
      : optionGroups({
          query,
          setting,
          current: snapshot.settings,
          onOption: (value) => {
            onDismiss();
            setting.apply(value, settingActions);
          },
        });
  const rows = groups.flatMap((group) => group.rows);
  const active = Math.max(0, Math.min(highlighted, rows.length - 1));

  const back = () => {
    showSetting(null);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      setting !== null &&
      query === "" &&
      event.key === "Backspace" &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      back();
      return;
    }
    handleListKey(event, {
      count: rows.length,
      active,
      onMove: setHighlighted,
      onChoose: (index) => {
        rows[index]?.choose();
      },
      onEscape: setting === null ? onDismiss : back,
    });
  };

  return (
    <PopupPanel
      label="Command palette"
      closeLabel="Close command palette"
      input={{
        label: setting === null ? "Search actions and settings" : setting.label,
        placeholder: setting === null ? "Type a command" : "Choose an option",
        query,
        onQueryChange: changeQuery,
      }}
      scope={setting?.label ?? null}
      divided
      onKeyDown={onKeyDown}
      onDismiss={onDismiss}
      footer={
        <>
          <span>
            <kbd>↵</kbd> Select
          </span>
          <span>
            <kbd>Esc</kbd> {setting === null ? "Close" : "Back"}
          </span>
        </>
      }
    >
      <PaletteResults groups={groups} active={active} onHighlight={setHighlighted} />
    </PopupPanel>
  );
}
