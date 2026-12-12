import { useState } from "react";
import type { AppSettings } from "../../../shared/api";
import type { WorkspaceDialog } from "../workspace/workspace";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { AppearanceSection } from "./settings/AppearanceSection";
import { EditorSection } from "./settings/EditorSection";
import { Modal } from "./Modal";
import { SETTINGS_SECTIONS, type SettingsSectionId } from "./settings/sections";
import { SettingsNav } from "./settings/SettingsNav";
import { ShortcutsSection } from "./settings/ShortcutsSection";
import { TexSection } from "./settings/TexSection";
import { UpdatesSection } from "./settings/UpdatesSection";

function sectionFor(dialog: WorkspaceDialog): SettingsSectionId {
  return dialog === "shortcuts" ? "shortcuts" : "appearance";
}

function SectionContent({
  section,
  settings,
}: {
  readonly section: SettingsSectionId;
  readonly settings: AppSettings;
}) {
  switch (section) {
    case "appearance":
      return <AppearanceSection settings={settings} />;
    case "editor":
      return <EditorSection settings={settings} />;
    case "tex":
      return <TexSection settings={settings} />;
    case "updates":
      return <UpdatesSection settings={settings} />;
    case "shortcuts":
      return <ShortcutsSection />;
  }
}

function SettingsWindow({ settings }: { readonly settings: AppSettings }) {
  const workspace = useWorkspace();
  const { dialog } = useWorkspaceSnapshot();
  const [seenDialog, setSeenDialog] = useState(dialog);
  const [section, setSection] = useState(() => sectionFor(dialog));
  const close = () => {
    workspace.setDialog(null);
  };

  if (dialog !== seenDialog) {
    setSeenDialog(dialog);
    setSection(sectionFor(dialog));
  }

  return (
    <Modal placement="soft" panelClassName="settings" label="Settings" onClose={close}>
      <SettingsNav current={section} onSelect={setSection} />
      <div className="settings__content">
        <div className="settings__header">
          <h2>{SETTINGS_SECTIONS.find(({ id }) => id === section)?.label}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}>
            ✕
          </button>
        </div>
        <div key={section} className="settings__body">
          <SectionContent section={section} settings={settings} />
        </div>
      </div>
    </Modal>
  );
}

export function SettingsDialog() {
  const { settings } = useWorkspaceSnapshot();
  return settings === null ? null : <SettingsWindow settings={settings} />;
}
