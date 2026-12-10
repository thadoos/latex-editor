import type { AppSettings, UpdateStatus } from "../../../../shared/api";
import { settingDefinitions } from "../../settings/definitions";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { SegmentedSetting } from "./SegmentedSetting";
import { SettingRow } from "./SettingRow";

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

function UpdateStatusRow() {
  const workspace = useWorkspace();
  const { update } = useWorkspaceSnapshot();
  return (
    <SettingRow
      label="Status"
      hint={updateText(update)}
      control={
        update?.state === "ready" ? (
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              void workspace.installUpdate();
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
        )
      }
    />
  );
}

export function UpdatesSection({ settings }: { readonly settings: AppSettings }) {
  const channel = settingDefinitions(window.latexApp.platform).find(
    ({ id }) => id === "update-channel",
  );
  return (
    <>
      {channel !== undefined && <SegmentedSetting definition={channel} settings={settings} />}
      <UpdateStatusRow />
    </>
  );
}
