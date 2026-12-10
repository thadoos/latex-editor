import type { AppSettings } from "../../../../shared/api";
import { settingDefinitions } from "../../settings/definitions";
import { SegmentedSetting } from "./SegmentedSetting";

export function EditorSection({ settings }: { readonly settings: AppSettings }) {
  return settingDefinitions(window.latexApp.platform)
    .filter(({ id }) => id === "vim-mode")
    .map((definition) => (
      <SegmentedSetting key={definition.id} definition={definition} settings={settings} />
    ));
}
