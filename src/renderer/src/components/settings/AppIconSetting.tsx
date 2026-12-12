import bracesIcon from "../../../../../resources/icons/braces.png";
import xlIcon from "../../../../../resources/icons/xl.png";
import type { AppIcon, AppSettings } from "../../../../shared/api";
import type { SettingDefinition } from "../../settings/definitions";
import { useSettingActions } from "../../settings/use-setting-actions";
import { SettingRow } from "./SettingRow";

const ICON_IMAGES: Readonly<Record<AppIcon, string>> = {
  xl: xlIcon,
  braces: bracesIcon,
};

interface AppIconSettingProps {
  readonly definition: SettingDefinition;
  readonly settings: AppSettings;
}

export function AppIconSetting({ definition, settings }: AppIconSettingProps) {
  const actions = useSettingActions();
  const current = definition.value(settings);
  return (
    <SettingRow
      label={definition.label}
      hint={definition.hint}
      control={
        <div className="icon-choices" role="radiogroup" aria-label={definition.label}>
          {definition.options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={option.value === current}
              aria-label={option.label}
              title={option.label}
              className={`icon-choices__option ${option.value === current ? "icon-choices__option--active" : ""}`}
              onClick={() => {
                definition.apply(option.value, actions);
              }}
            >
              <img
                className="icon-choices__image"
                src={ICON_IMAGES[option.value as AppIcon]}
                alt=""
              />
            </button>
          ))}
        </div>
      }
    />
  );
}
