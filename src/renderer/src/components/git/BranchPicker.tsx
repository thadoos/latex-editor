import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { GitStore } from "../../git/git-store";
import { useGit, useGitSnapshot } from "../../git/git-context";
import { handleListKey } from "../popup/list-keys";
import { FloatingMenu } from "./FloatingMenu";
import { GitIcon } from "./GitIcons";
import { RemoteForm } from "./RemoteForm";

type Mode = "list" | "create" | "remote";

interface BranchEntry {
  readonly name: string;
  readonly section: "local" | "remote";
}

type Choice =
  | { readonly kind: "branch"; readonly entry: BranchEntry }
  | { readonly kind: "create" }
  | { readonly kind: "remote" };

interface BranchPickerProps {
  readonly current: string | null;
  readonly merging: boolean;
}

function takeError(git: GitStore): string {
  const message = git.getSnapshot().error;
  git.dismissError();
  return message ?? "Something went wrong";
}

function trackedLocally(remoteName: string, local: ReadonlySet<string>): boolean {
  return local.has(remoteName.slice(remoteName.indexOf("/") + 1));
}

export function BranchPicker({ current, merging }: BranchPickerProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const label = current ?? "Detached HEAD";

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="scm-branch"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Branch: ${label}. Switch branch`}
        title={`${label} - switch branch`}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <GitIcon name="branch" size={14} />
        <span className="scm-header__name">{label}</span>
        <GitIcon name="chevronDown" size={12} />
      </button>
      {open && (
        <BranchMenu
          anchorRef={buttonRef}
          current={current}
          merging={merging}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

interface BranchMenuProps {
  readonly anchorRef: RefObject<HTMLElement | null>;
  readonly current: string | null;
  readonly merging: boolean;
  readonly onClose: () => void;
}

function BranchMenu({ anchorRef, current, merging, onClose }: BranchMenuProps) {
  const git = useGit();
  const { branches, remotes, busy, syncing } = useGitSnapshot();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>("list");
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const createRef = useRef<HTMLInputElement>(null);
  const revealActive = useCallback((node: HTMLButtonElement | null) => {
    node?.scrollIntoView({ block: "nearest" });
  }, []);
  const locked = busy || syncing !== null;
  const branchingLocked = locked || merging;

  useEffect(() => {
    void git.loadBranches();
    void git.loadRemotes();
  }, [git]);

  const entries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const local = new Set(branches?.local ?? []);
    const matches = (name: string) => needle === "" || name.toLowerCase().includes(needle);
    return [
      ...(branches?.local ?? [])
        .filter(matches)
        .map((name): BranchEntry => ({ name, section: "local" })),
      ...(branches?.remote ?? [])
        .filter((name) => !trackedLocally(name, local) && matches(name))
        .map((name): BranchEntry => ({ name, section: "remote" })),
    ];
  }, [branches, query]);

  const choices: readonly Choice[] = useMemo(
    () => [
      ...entries.map((entry): Choice => ({ kind: "branch", entry })),
      { kind: "create" },
      { kind: "remote" },
    ],
    [entries],
  );
  const activeIndex = Math.min(active, choices.length - 1);

  useEffect(() => {
    if (mode === "create") createRef.current?.focus();
  }, [mode]);

  const backToList = () => {
    setMode("list");
    setCreateError(null);
    filterRef.current?.focus();
  };

  const choose = (choice: Choice | undefined) => {
    if (choice === undefined) return;
    if (choice.kind === "create") {
      if (merging) return;
      setNewName(query.trim());
      setMode("create");
    } else if (choice.kind === "remote") {
      setMode("remote");
    } else if (choice.entry.name === current) {
      onClose();
    } else if (!branchingLocked) {
      onClose();
      void git.switchBranch(choice.entry.name);
    }
  };

  const createBranch = async () => {
    const name = newName.trim();
    if (name === "") {
      setCreateError("Enter a branch name");
      return;
    }
    if (await git.createBranch(name)) {
      onClose();
    } else {
      setCreateError(takeError(git));
    }
  };

  const addRemote = async (name: string, url: string): Promise<string | null> => {
    if (await git.addRemote(name, url)) {
      backToList();
      return null;
    }
    return takeError(git);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (mode !== "list") return;
    handleListKey(event, {
      count: choices.length,
      active: activeIndex,
      onMove: setActive,
      onChoose: (index) => {
        choose(choices[index]);
      },
      onEscape: () => {
        onClose();
        anchorRef.current?.focus();
      },
    });
  };

  const itemProps = (index: number) => ({
    ref: index === activeIndex ? revealActive : undefined,
    className: `branch-menu__item ${index === activeIndex ? "branch-menu__item--active" : ""}`,
    tabIndex: -1,
    onPointerMove: () => {
      setActive(index);
    },
  });

  const renderSection = (section: "local" | "remote", title: string) => {
    const rows = entries.filter((entry) => entry.section === section);
    if (rows.length === 0) return null;
    return (
      <>
        <div className="branch-menu__heading" role="presentation">
          {title}
        </div>
        {rows.map((entry) => {
          const index = choices.findIndex(
            (choice) => choice.kind === "branch" && choice.entry === entry,
          );
          const isCurrent = entry.name === current;
          return (
            <button
              key={`${section}:${entry.name}`}
              type="button"
              role="option"
              aria-selected={isCurrent}
              title={entry.name}
              disabled={branchingLocked && !isCurrent}
              {...itemProps(index)}
              onClick={() => {
                choose(choices[index]);
              }}
            >
              <span className="branch-menu__check">
                {isCurrent && <GitIcon name="check" size={13} />}
              </span>
              <span className="branch-menu__name">{entry.name}</span>
            </button>
          );
        })}
      </>
    );
  };

  const createIndex = entries.length;
  const remoteIndex = entries.length + 1;

  return (
    <FloatingMenu
      anchorRef={anchorRef}
      align="start"
      width={300}
      label="Branches"
      role="dialog"
      className="branch-menu"
      onClose={onClose}
      onKeyDown={onKeyDown}
    >
      <input
        ref={filterRef}
        autoFocus
        className="branch-menu__filter"
        placeholder="Filter branches"
        aria-label="Filter branches"
        spellCheck={false}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
      />
      <div role="listbox" aria-label="Branches" className="branch-menu__list">
        {renderSection("local", "Local")}
        {renderSection("remote", "Remote")}
        {entries.length === 0 && (
          <p className="branch-menu__empty">
            {branches === null ? "Loading branches…" : "No branches match."}
          </p>
        )}
      </div>
      <div className="branch-menu__group">
        {mode === "create" ? (
          <div className="branch-form">
            <input
              ref={createRef}
              className="branch-form__input"
              placeholder="New branch name"
              aria-label="New branch name"
              spellCheck={false}
              autoComplete="off"
              value={newName}
              onChange={(event) => {
                setNewName(event.target.value);
                setCreateError(null);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Escape") {
                  event.preventDefault();
                  backToList();
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  void createBranch();
                }
              }}
            />
            {createError === null ? (
              <p className="branch-form__hint">Enter to create from HEAD, Esc to cancel</p>
            ) : (
              <p className="branch-form__error" role="alert">
                {createError}
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            role="option"
            aria-selected={false}
            disabled={branchingLocked}
            {...itemProps(createIndex)}
            onClick={() => {
              choose({ kind: "create" });
            }}
          >
            <span className="branch-menu__check">
              <GitIcon name="plus" size={13} />
            </span>
            <span className="branch-menu__name">Create branch from HEAD…</span>
          </button>
        )}
      </div>
      <div className="branch-menu__group">
        <div className="branch-menu__heading" role="presentation">
          Remotes
        </div>
        {remotes.length === 0 && mode !== "remote" && (
          <p className="branch-menu__empty">No remotes yet.</p>
        )}
        {remotes.map((remote) => (
          <div key={remote.name} className="branch-menu__remote" title={remote.url}>
            <span className="branch-menu__remote-name">{remote.name}</span>
            <span className="branch-menu__remote-url">{remote.url}</span>
          </div>
        ))}
        {mode === "remote" ? (
          <RemoteForm
            defaultName={remotes.length === 0 ? "origin" : ""}
            onSubmit={addRemote}
            onCancel={backToList}
          />
        ) : (
          <button
            type="button"
            role="option"
            aria-selected={false}
            disabled={locked}
            {...itemProps(remoteIndex)}
            onClick={() => {
              choose({ kind: "remote" });
            }}
          >
            <span className="branch-menu__check">
              <GitIcon name="plus" size={13} />
            </span>
            <span className="branch-menu__name">Add remote…</span>
          </button>
        )}
      </div>
    </FloatingMenu>
  );
}
