import type { AppSettings } from "../../../../shared/api";
import { settingDefinitions } from "../../settings/definitions";
import { AppIconSetting } from "./AppIconSetting";
import { SegmentedSetting } from "./SegmentedSetting";

export function AppearanceSection({ settings }: { readonly settings: AppSettings }) {
  return settingDefinitions(window.latexApp.platform)
    .filter(
      ({ id }) =>
        id === "theme" ||
        id === "interface-style" ||
        id === "sidebar-style" ||
        id === "app-icon" ||
        id === "scroll-sync" ||
        id === "show-hidden-files",
    )
    .map((definition) => {
      const Setting = definition.id === "app-icon" ? AppIconSetting : SegmentedSetting;
      return <Setting key={definition.id} definition={definition} settings={settings} />;
    });
}
