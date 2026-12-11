import type { GitCommit, GitCommitFile } from "../../../../shared/git";
import { encodeDiffKey } from "../../../../shared/git";
import type { GraphRow } from "../../git/graph";
import { useGitSnapshot } from "../../git/git-context";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { FileIcon } from "../FileIcon";
import { splitPath, statusLabel, statusLetter } from "./change-format";
import { formatCommitDate } from "./relative-time";
import { GraphContinuation } from "./GraphCell";

interface CommitFileRowProps {
  readonly hash: string;
  readonly file: GitCommitFile;
}

function CommitFileRow({ hash, file }: CommitFileRowProps) {
  const workspace = useWorkspace();
  const { activePath } = useWorkspaceSnapshot();
  const { name, dir } = splitPath(file.path);
  const target = {
    kind: "commit",
    hash,
    path: file.path,
    originalPath: file.originalPath,
  } as const;
  const tooltip = [
    file.originalPath === null ? file.path : `${file.originalPath} → ${file.path}`,
    statusLabel(file.kind),
  ].join("\n");

  return (
    <li>
      <div
        className={`tree__row scm-row ${activePath === encodeDiffKey(target) ? "tree__row--active" : ""}`}
      >
        <button
          type="button"
          className="tree__main scm-row__main"
          title={tooltip}
          onClick={() => {
            workspace.openDiff(target, "preview");
          }}
          onDoubleClick={() => {
            workspace.openDiff(target, "permanent");
          }}
        >
          <FileIcon path={file.path} kind="file" />
          <span
            className={`tree__name scm-row__name ${file.kind === "deleted" ? "scm-row__name--deleted" : ""}`}
          >
            {name}
          </span>
          {dir !== "" && <span className="scm-row__dir">{dir}</span>}
        </button>
        <span
          className={`scm-badge scm-badge--${file.kind}`}
          title={statusLabel(file.kind)}
          aria-label={statusLabel(file.kind)}
        >
          {statusLetter(file.kind)}
        </span>
      </div>
    </li>
  );
}

interface CommitDetailProps {
  readonly commit: GitCommit;
  readonly row: GraphRow | null;
  readonly laneCount: number;
}

export function CommitDetail({ commit, row, laneCount }: CommitDetailProps) {
  const { commitFiles, commitFilesLoading } = useGitSnapshot();
  return (
    <div className="scm-detail">
      {row !== null && <GraphContinuation row={row} laneCount={laneCount} />}
      <div className="scm-detail__body">
        <p className="scm-detail__subject">{commit.subject}</p>
        <dl className="scm-detail__meta">
          <dt>Commit</dt>
          <dd className="scm-detail__hash" title={commit.hash}>
            {commit.hash}
          </dd>
          <dt>Author</dt>
          <dd>{commit.authorName}</dd>
          <dt>Date</dt>
          <dd>{formatCommitDate(commit.date)}</dd>
        </dl>
        {commitFilesLoading && <p className="scm-detail__note">Loading changes…</p>}
        {!commitFilesLoading && commitFiles.length === 0 && (
          <p className="scm-detail__note">No file changes</p>
        )}
        {commitFiles.length > 0 && (
          <ul className="tree scm-detail__files">
            {commitFiles.map((file) => (
              <CommitFileRow
                key={`${file.originalPath ?? ""}>${file.path}`}
                hash={commit.hash}
                file={file}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
