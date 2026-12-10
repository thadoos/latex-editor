import type { AppSettings, TexStatus } from "../../../../shared/api";
import { settingDefinitions } from "../../settings/definitions";
import { useSettingActions } from "../../settings/use-setting-actions";
import { useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { SettingRow } from "./SettingRow";

function texText(tex: TexStatus | null): string {
  switch (tex?.state) {
    case "ready":
      return `${tex.description ?? "TeX"} (${tex.source === "managed" ? "TinyTeX" : (tex.source ?? "")})`;
    case "installing":
      return tex.progress?.message ?? "Installing";
    case "checking":
      return "Checking…";
    default:
      return "No working TeX found";
  }
}

function TexStatusRow() {
  const { tex } = useWorkspaceSnapshot();
  return (
    <SettingRow
      label="Status"
      hint={
        <span className="setting-row__status">
          <span
            className={`status-dot status-dot--${tex?.state === "ready" ? "success" : "idle"}`}
          />
          {texText(tex)}
        </span>
      }
      control={
        tex?.managedInstallSupported === true &&
        tex.source !== "managed" && (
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
        )
      }
    >
      {tex?.error !== null && tex?.error !== undefined && (
        <p className="dialog__error">{tex.error}</p>
      )}
    </SettingRow>
  );
}

function TexSourceRow({ settings }: { readonly settings: AppSettings }) {
  const actions = useSettingActions();
  const definition = settingDefinitions(window.latexApp.platform).find(
    ({ id }) => id === "tex-source",
  );
  if (definition === undefined) {
    return null;
  }
  const current = definition.value(settings);

  return (
    <SettingRow
      label={definition.label}
      hint={definition.hint}
      control={
        current === "custom" && (
          <button type="button" className="button" onClick={actions.chooseCustomTex}>
            Choose Folder…
          </button>
        )
      }
    >
      <div className="choices" role="radiogroup" aria-label={definition.label}>
        {definition.options.map((option) => (
          <label key={option.value} className="choice">
            <input
              type="radio"
              name={definition.id}
              checked={current === option.value}
              onChange={() => {
                definition.apply(option.value, actions);
              }}
            />
            <span>
              <span className="choice__label">{option.label}</span>
              <span className="choice__hint">
                {option.value === "custom" && settings.customTexPath !== null
                  ? settings.customTexPath
                  : option.hint}
              </span>
            </span>
          </label>
        ))}
      </div>
    </SettingRow>
  );
}

export function TexSection({ settings }: { readonly settings: AppSettings }) {
  return (
    <>
      <TexStatusRow />
      <TexSourceRow settings={settings} />
    </>
  );
}
