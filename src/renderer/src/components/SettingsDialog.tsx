import { useRef, useState } from "react";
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
  shortcutQuery,
}: {
  readonly section: SettingsSectionId;
  readonly settings: AppSettings;
  readonly shortcutQuery: string;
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
      return <ShortcutsSection query={shortcutQuery} />;
  }
}

function SettingsWindow({ settings }: { readonly settings: AppSettings }) {
  const workspace = useWorkspace();
  const { dialog } = useWorkspaceSnapshot();
  const [seenDialog, setSeenDialog] = useState(dialog);
  const [section, setSection] = useState(() => sectionFor(dialog));
  const [shortcutQuery, setShortcutQuery] = useState("");
  const shortcutsSearchRef = useRef<HTMLInputElement>(null);
  const close = () => {
    workspace.setDialog(null);
  };

  if (dialog !== seenDialog) {
    setSeenDialog(dialog);
    setSection(sectionFor(dialog));
  }

  const headerClassName =
    section === "shortcuts" ? "settings__header settings__header--shortcuts" : "settings__header";

  return (
    <Modal
      placement="soft"
      panelClassName="settings"
      label="Settings"
      onClose={close}
      initialFocusRef={section === "shortcuts" ? shortcutsSearchRef : undefined}
    >
      <SettingsNav current={section} onSelect={setSection} />
      <div className="settings__content">
        <div className={headerClassName}>
          <h2>{SETTINGS_SECTIONS.find(({ id }) => id === section)?.label}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}>
            ✕
          </button>
          {section === "shortcuts" && (
            <input
              ref={shortcutsSearchRef}
              type="search"
              className="settings__shortcut-search"
              placeholder="Search shortcuts"
              aria-label="Search shortcuts"
              value={shortcutQuery}
              onChange={(event) => {
                setShortcutQuery(event.currentTarget.value);
              }}
              autoFocus
            />
          )}
        </div>
        <div key={section} className="settings__body">
          <SectionContent section={section} settings={settings} shortcutQuery={shortcutQuery} />
        </div>
      </div>
    </Modal>
  );
}

export function SettingsDialog() {
  const { settings } = useWorkspaceSnapshot();
  return settings === null ? null : <SettingsWindow settings={settings} />;
}
