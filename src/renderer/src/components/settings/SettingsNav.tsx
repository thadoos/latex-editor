import { SETTINGS_SECTIONS, type SettingsSectionId } from "./sections";

interface SettingsNavProps {
  readonly current: SettingsSectionId;
  readonly onSelect: (section: SettingsSectionId) => void;
}

export function SettingsNav({ current, onSelect }: SettingsNavProps) {
  return (
    <nav className="settings__nav" aria-label="Settings sections">
      <h1 className="settings__title">Settings</h1>
      {SETTINGS_SECTIONS.map((section) => (
        <button
          key={section.id}
          type="button"
          className="settings__nav-item"
          aria-current={section.id === current ? "page" : undefined}
          onClick={() => {
            onSelect(section.id);
          }}
        >
          {section.label}
        </button>
      ))}
    </nav>
  );
}
