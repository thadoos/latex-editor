import type { AppSettings } from "../../../../shared/api";
import type { PaletteAction } from "../../commands/actions";
import { filterByQuery } from "../../commands/filter";
import type { SettingDefinition } from "../../settings/definitions";

export interface PaletteRow {
  readonly id: string;
  readonly label: string;
  readonly matches: readonly number[];
  readonly detail: string | null;
  readonly choose: () => void;
}

export interface PaletteGroup {
  readonly label: string | null;
  readonly rows: readonly PaletteRow[];
}

interface RootGroupsInput {
  readonly query: string;
  readonly actions: readonly PaletteAction[];
  readonly settings: readonly SettingDefinition[];
  readonly current: AppSettings | null;
  readonly onAction: (action: PaletteAction) => void;
  readonly onSetting: (setting: SettingDefinition) => void;
}

interface OptionGroupsInput {
  readonly query: string;
  readonly setting: SettingDefinition;
  readonly current: AppSettings | null;
  readonly onOption: (value: string) => void;
}

function nonEmpty(groups: readonly PaletteGroup[]): PaletteGroup[] {
  return groups.filter((group) => group.rows.length > 0);
}

export function rootGroups({
  query,
  actions,
  settings,
  current,
  onAction,
  onSetting,
}: RootGroupsInput): PaletteGroup[] {
  const actionRows = filterByQuery(actions, query, (action) => action.label).map(
    ({ item, matches }) => ({
      id: item.id,
      label: item.label,
      matches,
      detail: item.keys,
      choose: () => {
        onAction(item);
      },
    }),
  );
  const settingRows =
    current === null
      ? []
      : filterByQuery(settings, query, (setting) => setting.label).map(({ item, matches }) => ({
          id: item.id,
          label: item.label,
          matches,
          detail:
            item.options.find((option) => option.value === item.value(current))?.label ?? null,
          choose: () => {
            onSetting(item);
          },
        }));
  return nonEmpty([
    { label: "Actions", rows: actionRows },
    { label: "Settings", rows: settingRows },
  ]);
}

export function optionGroups({
  query,
  setting,
  current,
  onOption,
}: OptionGroupsInput): PaletteGroup[] {
  const selected = current === null ? null : setting.value(current);
  const rows = filterByQuery(setting.options, query, (option) => option.label).map(
    ({ item, matches }) => ({
      id: item.value,
      label: item.label,
      matches,
      detail: item.value === selected ? "✓" : null,
      choose: () => {
        onOption(item.value);
      },
    }),
  );
  return nonEmpty([{ label: null, rows }]);
}
