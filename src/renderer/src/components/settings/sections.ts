export const SETTINGS_SECTIONS = [
  { id: "appearance", label: "Appearance" },
  { id: "editor", label: "Editor" },
  { id: "tex", label: "TeX" },
  { id: "updates", label: "Updates" },
  { id: "shortcuts", label: "Shortcuts" },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];
