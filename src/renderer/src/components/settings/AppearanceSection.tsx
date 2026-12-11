import type { AppSettings } from "../../../../shared/api";
import { settingDefinitions } from "../../settings/definitions";
import { SegmentedSetting } from "./SegmentedSetting";

export function AppearanceSection({ settings }: { readonly settings: AppSettings }) {
  return settingDefinitions(window.latexApp.platform)
    .filter(
      ({ id }) =>
        id === "theme" ||
        id === "interface-style" ||
        id === "sidebar-style" ||
        id === "scroll-sync" ||
        id === "show-hidden-files",
    )
    .map((definition) => (
      <SegmentedSetting key={definition.id} definition={definition} settings={settings} />
    ));
}
