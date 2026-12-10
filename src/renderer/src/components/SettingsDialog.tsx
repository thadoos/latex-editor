import type {
  SidebarStyle,
  TexSource,
  ThemePreference,
  UpdateChannel,
  UpdateStatus,
} from "../../../shared/api";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { Dialog } from "./Dialog";
import { Segmented } from "./Segmented";

const THEMES: readonly { readonly value: ThemePreference; readonly label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const SIDEBAR_STYLES: readonly { readonly value: SidebarStyle; readonly label: string }[] = [
  { value: "translucent", label: "Translucent" },
  { value: "opaque", label: "Opaque" },
];

const CHANNELS: readonly { readonly value: UpdateChannel; readonly label: string }[] = [
  { value: "stable", label: "Stable" },
  { value: "beta", label: "Beta" },
];

const TEX_SOURCES: readonly {
  readonly value: TexSource;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    value: "auto",
    label: "Automatic",
    hint: "Use an installed TeX Live or MacTeX, otherwise the app's TinyTeX.",
  },
  { value: "managed", label: "TinyTeX", hint: "Always use the TinyTeX installed by this app." },
  { value: "custom", label: "Custom folder", hint: "Use the latexmk in a folder you choose." },
];

function updateText(status: UpdateStatus | null): string {
  switch (status?.state) {
    case undefined:
    case "idle":
      return "Updates are checked automatically.";
    case "unsupported":
      return "Updates aren't available for this build.";
    case "checking":
      return "Checking for updates…";
    case "current":
      return "LaTeX Editor is up to date.";
    case "downloading":
      return `Downloading version ${status.version ?? ""}…`;
    case "ready":
      return `Version ${status.version ?? ""} is ready to install.`;
    case "error":
      return `Update check failed: ${status.message ?? "unknown error"}`;
  }
}

export function SettingsDialog() {
  const workspace = useWorkspace();
  const { settings, tex, update } = useWorkspaceSnapshot();
  const close = () => {
    workspace.setDialog(null);
  };
  if (settings === null) {
    return null;
  }

  return (
    <Dialog
      title="Settings"
      onClose={close}
      footer={
        <button type="button" className="button button--primary" onClick={close}>
          Done
        </button>
      }
    >
      <section className="setting">
        <h2>Appearance</h2>
        <Segmented
          label="Appearance"
          value={settings.theme}
          options={THEMES}
          onChange={(theme) => void workspace.updateSettings({ theme })}
        />
        {window.latexApp.platform === "darwin" && (
          <>
            <h3>Sidebar</h3>
            <Segmented
              label="Sidebar"
              value={settings.sidebarStyle}
              options={SIDEBAR_STYLES}
              onChange={(sidebarStyle) => void workspace.updateSettings({ sidebarStyle })}
            />
          </>
        )}
      </section>

      <section className="setting">
        <h2>TeX</h2>
        <p className="setting__status">
          <span
            className={`status-dot status-dot--${tex?.state === "ready" ? "success" : "idle"}`}
          />
          {tex?.state === "ready"
            ? `${tex.description ?? "TeX"} (${tex.source === "managed" ? "TinyTeX" : (tex.source ?? "")})`
            : tex?.state === "installing"
              ? (tex.progress?.message ?? "Installing")
              : tex?.state === "checking"
                ? "Checking…"
                : "No working TeX found"}
        </p>
        {tex?.error !== null && tex?.error !== undefined && (
          <p className="dialog__error">{tex.error}</p>
        )}
        <div className="choices" role="radiogroup" aria-label="TeX installation">
          {TEX_SOURCES.map((source) => (
            <label key={source.value} className="choice">
              <input
                type="radio"
                name="tex-source"
                checked={settings.texSource === source.value}
                onChange={() => {
                  if (source.value === "custom") {
                    void window.latexApp.chooseCustomTex().then(() => workspace.refreshSettings());
                  } else {
                    void workspace.updateSettings({ texSource: source.value });
                  }
                }}
              />
              <span>
                <span className="choice__label">{source.label}</span>
                <span className="choice__hint">
                  {source.value === "custom" && settings.customTexPath !== null
                    ? settings.customTexPath
                    : source.hint}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="setting__actions">
          {settings.texSource === "custom" && (
            <button
              type="button"
              className="button"
              onClick={() =>
                void window.latexApp.chooseCustomTex().then(() => workspace.refreshSettings())
              }
            >
              Choose Folder…
            </button>
          )}
          {tex?.managedInstallSupported === true && tex.source !== "managed" && (
            <button
              type="button"
              className="button"
              disabled={tex.state === "installing"}
              onClick={() => {
                window.latexApp.installManagedTex();
              }}
            >
              {tex.state === "installing" ? "Installing TinyTeX…" : "Install TinyTeX"}
            </button>
          )}
        </div>
      </section>

      <section className="setting">
        <h2>Updates</h2>
        <Segmented
          label="Update channel"
          value={settings.updateChannel}
          options={CHANNELS}
          onChange={(updateChannel) => void workspace.updateSettings({ updateChannel })}
        />
        <p className="setting__status">{updateText(update)}</p>
        <div className="setting__actions">
          {update?.state === "ready" ? (
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                window.latexApp.installUpdate();
              }}
            >
              Restart to Update
            </button>
          ) : (
            <button
              type="button"
              className="button"
              disabled={update?.state === "unsupported" || update?.state === "checking"}
              onClick={() => {
                window.latexApp.checkForUpdates();
              }}
            >
              Check Now
            </button>
          )}
        </div>
      </section>
    </Dialog>
  );
}
