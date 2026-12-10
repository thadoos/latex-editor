import type { AppSettings } from "../../../../shared/api";
import type { SettingDefinition } from "../../settings/definitions";
import { useSettingActions } from "../../settings/use-setting-actions";
import { Segmented } from "../Segmented";
import { SettingRow } from "./SettingRow";

interface SegmentedSettingProps {
  readonly definition: SettingDefinition;
  readonly settings: AppSettings;
}

export function SegmentedSetting({ definition, settings }: SegmentedSettingProps) {
  const actions = useSettingActions();
  return (
    <SettingRow
      label={definition.label}
      hint={definition.hint}
      control={
        <Segmented
          label={definition.label}
          value={definition.value(settings)}
          options={definition.options}
          onChange={(value) => {
            definition.apply(value, actions);
          }}
        />
      }
    />
  );
}
