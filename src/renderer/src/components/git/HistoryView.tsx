import { useMemo, type KeyboardEvent } from "react";
import { useGit, useGitSnapshot } from "../../git/git-context";
import { layoutGraph } from "../../git/graph";
import { CommitDetail } from "./CommitDetail";
import { CommitRow } from "./CommitRow";
import { GitEmptyState } from "./GitEmptyState";
import { GitIcon } from "./GitIcons";
import { MAX_LANES } from "./GraphCell";
import { useNow } from "./use-now";

export function HistoryView() {
  const git = useGit();
  const { commits, hasMoreCommits, historyPath, selectedCommit } = useGitSnapshot();
  const rows = useMemo(() => layoutGraph(commits), [commits]);
  const showGraph = historyPath === null;
  const laneCount = Math.min(Math.max(1, ...rows.map((row) => row.lanes)), MAX_LANES);
  const nowMs = useNow();
  const focusedHash =
    commits.find((commit) => commit.hash === selectedCommit)?.hash ?? commits[0]?.hash ?? null;

  const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key === "Escape" && selectedCommit !== null) {
      event.stopPropagation();
      void git.selectCommit(null);
      return;
    }
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-commit-row]")];
    const current = buttons.findIndex((button) => button === document.activeElement);
    const next = buttons[current === -1 ? 0 : current + step];
    if (next !== undefined) {
      event.preventDefault();
      next.focus();
    }
  };

  return (
    <div className="scm-history">
      {historyPath !== null && (
        <div className="scm-filter">
          <span className="scm-filter__chip" title={historyPath}>
            <GitIcon name="history" size={12} />
            <span className="scm-filter__label">History: {historyPath}</span>
            <button
              type="button"
              className="scm-filter__clear"
              aria-label="Clear file history filter"
              title="Show all history"
              onClick={() => {
                void git.showFileHistory(null);
              }}
            >
              <GitIcon name="close" size={12} />
            </button>
          </span>
        </div>
      )}
      {commits.length === 0 ? (
        <GitEmptyState
          icon="commit"
          title={historyPath === null ? "No commits yet" : "No history for this file"}
          hint={
            historyPath === null
              ? "Commit your changes to start the history."
              : "This file has not been committed yet."
          }
        />
      ) : (
        <ul className="scm-commits" aria-label="Commit history" onKeyDown={handleKeyDown}>
          {commits.map((commit, index) => {
            const row = showGraph ? (rows[index] ?? null) : null;
            const selected = commit.hash === selectedCommit;
            return (
              <li
                key={commit.hash}
                className={`scm-commits__item ${selected ? "scm-commits__item--selected" : ""}`}
              >
                <CommitRow
                  commit={commit}
                  row={row}
                  laneCount={laneCount}
                  selected={selected}
                  focusable={commit.hash === focusedHash}
                  nowMs={nowMs}
                  onSelect={() => {
                    void git.selectCommit(selected ? null : commit.hash);
                  }}
                />
                {selected && <CommitDetail commit={commit} row={row} laneCount={laneCount} />}
              </li>
            );
          })}
        </ul>
      )}
      {hasMoreCommits && (
        <button
          type="button"
          className="button scm-history__more"
          onClick={() => {
            void git.loadHistory(false);
          }}
        >
          Load more
        </button>
      )}
    </div>
  );
}
