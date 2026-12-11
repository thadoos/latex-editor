import type { GitCommit } from "../../../../shared/git";
import type { GraphRow } from "../../git/graph";
import { GraphCell } from "./GraphCell";
import { parseRefs, type RefChip } from "./ref-chips";
import { formatRelativeTime } from "./relative-time";

const VISIBLE_CHIPS = 2;

function isHeadCommit(commit: GitCommit): boolean {
  return parseRefs(commit.refs).some((chip) => chip.kind === "head");
}

function orderedChips(commit: GitCommit): readonly RefChip[] {
  const order = { head: 0, tag: 1, branch: 2 } as const;
  return [...parseRefs(commit.refs)].sort((a, b) => order[a.kind] - order[b.kind]);
}

interface CommitRowProps {
  readonly commit: GitCommit;
  readonly row: GraphRow | null;
  readonly laneCount: number;
  readonly selected: boolean;
  readonly focusable: boolean;
  readonly nowMs: number;
  readonly onSelect: () => void;
}

export function CommitRow({
  commit,
  row,
  laneCount,
  selected,
  focusable,
  nowMs,
  onSelect,
}: CommitRowProps) {
  const chips = orderedChips(commit);
  const hidden = chips.slice(VISIBLE_CHIPS);
  return (
    <button
      type="button"
      className={`scm-history-commit ${selected ? "scm-history-commit--selected" : ""}`}
      data-commit-row=""
      aria-expanded={selected}
      tabIndex={focusable ? 0 : -1}
      title={`${commit.subject}\n${commit.shortHash}`}
      onClick={onSelect}
    >
      {row !== null && <GraphCell row={row} laneCount={laneCount} head={isHeadCommit(commit)} />}
      <span className="scm-history-commit__body">
        <span className="scm-history-commit__top">
          <span className="scm-history-commit__subject">{commit.subject}</span>
          {chips.slice(0, VISIBLE_CHIPS).map((chip) => (
            <span key={`${chip.kind}:${chip.label}`} className={`ref-chip ref-chip--${chip.kind}`}>
              {chip.label}
            </span>
          ))}
          {hidden.length > 0 && (
            <span
              className="ref-chip"
              title={hidden.map((chip) => chip.label).join("\n")}
            >{`+${String(hidden.length)}`}</span>
          )}
        </span>
        <span className="scm-history-commit__meta">
          <span className="scm-history-commit__author">{commit.authorName}</span>
          <span className="scm-history-commit__time">{formatRelativeTime(commit.date, nowMs)}</span>
        </span>
      </span>
    </button>
  );
}
