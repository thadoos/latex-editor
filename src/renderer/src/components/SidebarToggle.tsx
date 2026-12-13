import { commandDefinitions, formatAccelerator } from "../../../shared/commands";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

const { platform } = window.latexApp;
const SHORTCUT = formatAccelerator(
  commandDefinitions(platform)["toggle-sidebar"].accelerator ?? "",
  platform,
);

export function SidebarToggle() {
  const workspace = useWorkspace();
  const { settings } = useWorkspaceSnapshot();
  const collapsed = settings?.sidebarCollapsed ?? false;
  const label = collapsed ? "Keep sidebar open" : "Collapse sidebar";

  return (
    <button
      type="button"
      className="sidebar-toggle"
      aria-label={label}
      aria-pressed={!collapsed}
      title={`${label} (${SHORTCUT})`}
      onClick={() => {
        workspace.toggleSidebar();
      }}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16"
        />
      </svg>
    </button>
  );
}
