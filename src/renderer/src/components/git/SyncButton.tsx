import { useRef, useState, type KeyboardEvent } from "react";
import { useGit, useGitSnapshot } from "../../git/git-context";
import { FloatingMenu } from "./FloatingMenu";
import { GitIcon, type GitIconName } from "./GitIcons";
import { canFetch, canSync, syncLabel, type SyncAvailability } from "./sync-format";

interface SyncButtonProps {
  readonly branch: string | null;
  readonly hasCommits: boolean;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
}

interface MenuAction {
  readonly id: string;
  readonly label: string;
  readonly icon: GitIconName;
  readonly availability: SyncAvailability;
  readonly run: () => void;
}

export function SyncButton({ branch, hasCommits, upstream, ahead, behind }: SyncButtonProps) {
  const git = useGit();
  const { syncing, remotes } = useGitSnapshot();
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const busy = syncing !== null;
  const remoteCount = remotes.length;
  const sync = canSync({ branch, hasCommits, remoteCount, syncing: busy });
  const fetch = canFetch({ remoteCount, syncing: busy });
  const counts = syncLabel({ ahead, behind, upstream });
  const label = counts !== "" ? counts : remoteCount > 0 ? "Publish" : "Sync";
  const title =
    sync.reason ??
    (upstream === null ? "Publish this branch to the remote" : `Pull, then push (${upstream})`);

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
      availability: sync,
      run: () => void git.push(),
    },
  ];
  const firstEnabled = actions.find((action) => action.availability.enabled)?.id;

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    if (items.length === 0) return;
    const current = items.findIndex((item) => item === document.activeElement);
    items[(current + step + items.length) % items.length]?.focus();
  };

  return (
    <div ref={rootRef} className="scm-sync">
      <button
        type="button"
        className={`button scm-sync__main ${busy ? "scm-sync__main--busy" : ""}`}
        aria-label={`Sync: ${label}`}
        aria-busy={busy}
        title={title}
        disabled={!sync.enabled}
        onClick={() => {
          void git.sync();
        }}
      >
        <GitIcon name={busy ? "spinner" : "sync"} className={busy ? "scm-spin" : ""} />
        <span className="scm-sync__label">{label}</span>
      </button>
      <button
        type="button"
        className="button scm-sync__more"
        aria-label="More sync actions"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title="Fetch, pull or push"
        onClick={() => {
          setMenuOpen(!menuOpen);
        }}
      >
        <GitIcon name="chevronDown" />
      </button>
      {menuOpen && (
        <FloatingMenu
          anchorRef={rootRef}
          align="end"
          width={170}
          label="Sync actions"
          role="menu"
          onClose={() => {
            setMenuOpen(false);
          }}
          onKeyDown={onMenuKeyDown}
        >
          {actions.map((action) => (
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
          ))}
        </FloatingMenu>
      )}
    </div>
  );
}
