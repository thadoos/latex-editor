import { useRef, useState, type KeyboardEvent } from "react";
import { useGit, useGitSnapshot } from "../../git/git-context";
import { FloatingMenu } from "./FloatingMenu";
import { GitIcon, type GitIconName } from "./GitIcons";
import { canFetch, canSync, syncBadge, syncTitle, type SyncAvailability } from "./sync-format";

interface SyncButtonProps {
  readonly branch: string | null;
  readonly hasCommits: boolean;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
  readonly merging: boolean;
}

interface MenuAction {
  readonly id: string;
  readonly label: string;
  readonly icon: GitIconName;
  readonly availability: SyncAvailability;
  readonly run: () => void;
}

export function SyncButton({
  branch,
  hasCommits,
  upstream,
  ahead,
  behind,
  merging,
}: SyncButtonProps) {
  const git = useGit();
  const { syncing, remotes } = useGitSnapshot();
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const busy = syncing !== null;
  const remoteCount = remotes.length;
  const remoteState = { branch, hasCommits, remoteCount, syncing: busy };
  const push = canSync({ ...remoteState, merging: false });
  const sync = canSync({ ...remoteState, merging });
  const fetch = canFetch({ remoteCount, syncing: busy });
  const counts = { ahead, behind, upstream };
  const badge = syncBadge(counts, remoteCount > 0 && hasCommits);
  const title = busy ? "Syncing..." : syncTitle(counts, sync.reason);

  const actions: readonly MenuAction[] = [
    {
      id: "fetch",
      label: "Fetch",
      icon: "fetch",
      availability: fetch,
      run: () => void git.fetch(),
    },
    {
      id: "pull",
      label: "Pull",
      icon: "arrowDown",
      availability: sync,
      run: () => void git.pull(),
    },
    {
      id: "push",
      label: "Push",
      icon: "arrowUp",
      availability: push,
      run: () => void git.push(),
    },
  ];
  const refreshAction: MenuAction = {
    id: "refresh",
    label: "Refresh",
    icon: "refresh",
    availability: { enabled: true, reason: null },
    run: () => void git.refresh(),
  };
  const firstEnabled = [...actions, refreshAction].find(
    (action) => action.availability.enabled,
  )?.id;

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    if (items.length === 0) return;
    const current = items.findIndex((item) => item === document.activeElement);
    items[(current + step + items.length) % items.length]?.focus();
  };

  const renderItem = (action: MenuAction) => (
    <button
      key={action.id}
      type="button"
      role="menuitem"
      className="menu__item scm-menu-item"
      disabled={!action.availability.enabled}
      title={action.availability.reason ?? action.label}
      autoFocus={action.id === firstEnabled}
      onClick={() => {
        setMenuOpen(false);
        action.run();
      }}
    >
      <GitIcon name={action.icon} />
      <span>{action.label}</span>
    </button>
  );

  return (
    <div className="scm-actions">
      <button
        type="button"
        className="scm-icon-button scm-sync"
        aria-label={title}
        aria-busy={busy}
        title={title}
        disabled={!sync.enabled}
        onClick={() => {
          void git.sync();
        }}
      >
        <GitIcon name={busy ? "spinner" : "sync"} className={busy ? "scm-spin" : ""} />
        {badge !== "" && <span className="scm-sync__label">{badge}</span>}
      </button>
      <button
        ref={moreRef}
        type="button"
        className="scm-icon-button"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title="More actions"
        onClick={() => {
          setMenuOpen(!menuOpen);
        }}
      >
        <GitIcon name="more" />
      </button>
      {menuOpen && (
        <FloatingMenu
          anchorRef={moreRef}
          align="end"
          width={170}
          label="Source control actions"
          role="menu"
          onClose={() => {
            setMenuOpen(false);
          }}
          onKeyDown={onMenuKeyDown}
        >
          {actions.map(renderItem)}
          <div className="menu__separator" role="separator" />
          {renderItem(refreshAction)}
        </FloatingMenu>
      )}
    </div>
  );
}
