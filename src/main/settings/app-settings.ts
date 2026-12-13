import { mkdir, readFile, realpath } from "node:fs/promises";
import { dirname } from "node:path";
import type { AppSettings, ProjectLayout } from "../../shared/api";
import { clampEditorFontSize, DEFAULT_EDITOR_FONT_SIZE } from "../../shared/zoom";
import { writeFileAtomic } from "../project/text-files";

export const DEFAULT_APP_SETTINGS: AppSettings = {
  texSource: "auto",
  customTexPath: null,
  theme: "system",
  sidebarStyle: "translucent",
  interfaceStyle: "cards",
  appIcon: "xl",
  sidebarCollapsed: false,
  scrollSync: true,
  vimMode: false,
  showHiddenFiles: true,
  editorFontSize: DEFAULT_EDITOR_FONT_SIZE,
  updateChannel: "stable",
  recentProjects: [],
  trustedFolders: [],
  projectLayouts: {},
};

const TEX_SOURCES = new Set(["auto", "managed", "custom"]);
const THEMES = new Set(["system", "dark", "light"]);
const SIDEBAR_STYLES = new Set(["translucent", "opaque"]);
const INTERFACE_STYLES = new Set(["cards", "flat"]);
const APP_ICONS = new Set(["xl", "braces"]);
const CHANNELS = new Set(["stable", "beta"]);
const VIEW_MODES = new Set(["source", "split", "preview"]);
const MARKDOWN_MODES = new Set(["source", "live", "reading"]);
const MARKDOWN_EDIT_MODES = new Set(["source", "live"]);
const MAX_RECENT = 10;

function pick<T extends string>(value: unknown, allowed: ReadonlySet<string>, fallback: T): T {
  return typeof value === "string" && allowed.has(value) ? (value as T) : fallback;
}

function parseLayout(value: unknown): ProjectLayout | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const number = (key: string, fallback: number) => {
    const raw = record[key];
    return typeof raw === "number" && Number.isFinite(raw) ? raw : fallback;
  };
  return {
    sidebarWidth: Math.min(Math.max(number("sidebarWidth", 220), 140), 480),
    editorFraction: Math.min(Math.max(number("editorFraction", 0.5), 0.15), 0.85),
    viewMode: pick(record.viewMode, VIEW_MODES, "split"),
    markdownMode: pick(record.markdownMode, MARKDOWN_MODES, "live"),
    markdownEditMode: pick(record.markdownEditMode, MARKDOWN_EDIT_MODES, "live"),
    openPaths: Array.isArray(record.openPaths)
      ? record.openPaths.filter((path): path is string => typeof path === "string").slice(0, 30)
      : [],
    activePath: typeof record.activePath === "string" ? record.activePath : null,
  };
}

export function parseAppSettings(json: string): AppSettings {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
  if (typeof raw !== "object" || raw === null) {
    return DEFAULT_APP_SETTINGS;
  }
  const record = raw as Record<string, unknown>;
  const layouts: Record<string, ProjectLayout> = {};
  if (typeof record.projectLayouts === "object" && record.projectLayouts !== null) {
    for (const [path, layout] of Object.entries(record.projectLayouts)) {
      const parsed = parseLayout(layout);
      if (parsed !== null) {
        layouts[path] = parsed;
      }
    }
  }
  return {
    texSource: pick(record.texSource, TEX_SOURCES, DEFAULT_APP_SETTINGS.texSource),
    customTexPath:
      typeof record.customTexPath === "string" && record.customTexPath !== ""
        ? record.customTexPath
        : null,
    theme: pick(record.theme, THEMES, DEFAULT_APP_SETTINGS.theme),
    sidebarStyle: pick(record.sidebarStyle, SIDEBAR_STYLES, DEFAULT_APP_SETTINGS.sidebarStyle),
    interfaceStyle: pick(
      record.interfaceStyle,
      INTERFACE_STYLES,
      DEFAULT_APP_SETTINGS.interfaceStyle,
    ),
    appIcon: pick(record.appIcon, APP_ICONS, DEFAULT_APP_SETTINGS.appIcon),
    sidebarCollapsed: record.sidebarCollapsed === true,
    scrollSync: record.scrollSync !== false,
    vimMode: record.vimMode === true,
    showHiddenFiles: record.showHiddenFiles !== false,
    editorFontSize: clampEditorFontSize(record.editorFontSize),
    updateChannel: pick(record.updateChannel, CHANNELS, DEFAULT_APP_SETTINGS.updateChannel),
    recentProjects: Array.isArray(record.recentProjects)
      ? record.recentProjects
          .filter((path): path is string => typeof path === "string")
          .slice(0, MAX_RECENT)
      : [],
    trustedFolders: Array.isArray(record.trustedFolders)
      ? record.trustedFolders.filter((path): path is string => typeof path === "string")
      : [],
    projectLayouts: layouts,
  };
}

export type RendererSettingsPatch = Partial<
  Pick<
    AppSettings,
    | "texSource"
    | "theme"
    | "sidebarStyle"
    | "interfaceStyle"
    | "appIcon"
    | "sidebarCollapsed"
    | "scrollSync"
    | "vimMode"
    | "showHiddenFiles"
    | "editorFontSize"
    | "updateChannel"
    | "projectLayouts"
  >
>;

const RENDERER_TEX_SOURCES = new Set(["auto", "managed"]);

export function sanitiseSettingsPatch(patch: unknown): RendererSettingsPatch {
  if (typeof patch !== "object" || patch === null) {
    return {};
  }
  const record = patch as Record<string, unknown>;
  const merged = parseAppSettings(JSON.stringify({ ...DEFAULT_APP_SETTINGS, ...record }));
  const result: { -readonly [K in keyof RendererSettingsPatch]: RendererSettingsPatch[K] } = {};
  if (typeof record.texSource === "string" && RENDERER_TEX_SOURCES.has(record.texSource)) {
    result.texSource = merged.texSource;
  }
  if ("theme" in record) {
    result.theme = merged.theme;
  }
  if ("sidebarStyle" in record) {
    result.sidebarStyle = merged.sidebarStyle;
  }
  if ("interfaceStyle" in record) {
    result.interfaceStyle = merged.interfaceStyle;
  }
  if ("appIcon" in record) {
    result.appIcon = merged.appIcon;
  }
  if ("sidebarCollapsed" in record) {
    result.sidebarCollapsed = merged.sidebarCollapsed;
  }
  if ("scrollSync" in record) {
    result.scrollSync = merged.scrollSync;
  }
  if ("vimMode" in record) {
    result.vimMode = merged.vimMode;
  }
  if ("showHiddenFiles" in record) {
    result.showHiddenFiles = merged.showHiddenFiles;
  }
  if ("editorFontSize" in record) {
    result.editorFontSize = merged.editorFontSize;
  }
  if ("updateChannel" in record) {
    result.updateChannel = merged.updateChannel;
  }
  if ("projectLayouts" in record) {
    result.projectLayouts = merged.projectLayouts;
  }
  return result;
}

export class AppSettingsStore {
  #settings: AppSettings = DEFAULT_APP_SETTINGS;
  #writes: Promise<void> = Promise.resolve();

  constructor(private readonly path: string) {}

  async load(): Promise<AppSettings> {
    try {
      this.#settings = parseAppSettings(await readFile(this.path, "utf8"));
    } catch {
      this.#settings = DEFAULT_APP_SETTINGS;
    }
    return this.#settings;
  }

  get current(): AppSettings {
    return this.#settings;
  }

  update(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.#settings = { ...this.#settings, ...patch };
    const snapshot = JSON.stringify(this.#settings, null, 2);
    this.#writes = this.#writes
      .then(async () => {
        await mkdir(dirname(this.path), { recursive: true });
        await writeFileAtomic(this.path, Buffer.from(snapshot));
      })
      .catch(() => undefined);
    return this.#writes.then(() => this.#settings);
  }

  applyRendererPatch(patch: RendererSettingsPatch): Promise<AppSettings> {
    return this.update({
      ...patch,
      projectLayouts: { ...this.#settings.projectLayouts, ...patch.projectLayouts },
    });
  }

  addRecentProject(root: string): Promise<AppSettings> {
    const recentProjects = [
      root,
      ...this.#settings.recentProjects.filter((path) => path !== root),
    ].slice(0, MAX_RECENT);
    return this.update({ recentProjects });
  }

  removeRecentProject(root: string): Promise<AppSettings> {
    return this.update({
      recentProjects: this.#settings.recentProjects.filter((path) => path !== root),
    });
  }

  forgetProject(root: string): Promise<AppSettings> {
    return this.update({
      recentProjects: this.#settings.recentProjects.filter((path) => path !== root),
      projectLayouts: Object.fromEntries(
        Object.entries(this.#settings.projectLayouts).filter(([path]) => path !== root),
      ),
    });
  }

  async isTrustedFolder(root: string): Promise<boolean> {
    try {
      const real = await realpath(root);
      return this.#settings.trustedFolders.includes(real);
    } catch {
      return false;
    }
  }

  async trustFolder(root: string): Promise<void> {
    const real = await realpath(root);
    if (!this.#settings.trustedFolders.includes(real)) {
      await this.update({ trustedFolders: [...this.#settings.trustedFolders, real] });
    }
  }

  saveLayout(root: string, layout: ProjectLayout): Promise<AppSettings> {
    return this.update({ projectLayouts: { ...this.#settings.projectLayouts, [root]: layout } });
  }
}
