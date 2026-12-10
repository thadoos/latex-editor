import { useWorkspace } from "../workspace/workspace-context";
import type { SettingActions } from "./definitions";

export function useSettingActions(): SettingActions {
  const workspace = useWorkspace();
  return {
    updateSettings: (patch) => void workspace.updateSettings(patch),
    chooseCustomTex: () =>
      void window.latexApp.chooseCustomTex().then(() => workspace.refreshSettings()),
  };
}
