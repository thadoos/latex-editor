import { useEffect, useState } from "react";
import type { GitCommit, GitCommitFile } from "../../../../shared/git";
import { encodeDiffKey } from "../../../../shared/git";
import type { GraphRow } from "../../git/graph";
import { useGitSnapshot } from "../../git/git-context";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { FileIcon } from "../FileIcon";
import { countKinds, splitPath, statusLabel, statusLetter } from "./change-format";
import { formatCommitDate } from "./relative-time";
import { GitIcon } from "./GitIcons";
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

const COPIED_MS = 1500;

interface CopyHashButtonProps {
  readonly hash: string;
  readonly shortHash: string;
}

function CopyHashButton({ hash, shortHash }: CopyHashButtonProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => {
      setCopied(false);
    }, COPIED_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [copied]);

  return (
    <>
      <button
        type="button"
        className="scm-detail__hash"
        title={`Copy ${hash}`}
        aria-label={`Copy full hash ${shortHash}`}
        onClick={() => {
          void navigator.clipboard.writeText(hash).then(() => {
            setCopied(true);
          });
        }}
      >
        <span>{shortHash}</span>
        <GitIcon name={copied ? "check" : "copy"} size={12} />
      </button>
      <span className="scm-detail__copied" role="status" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}

interface CommitDetailProps {
  readonly commit: GitCommit;
  readonly row: GraphRow | null;
  readonly laneCount: number;
}

export function CommitDetail({ commit, row, laneCount }: CommitDetailProps) {
  const { commitFiles, commitFilesLoading } = useGitSnapshot();
  const kindCounts = countKinds(commitFiles);
  return (
    <div className="scm-detail">
      {row !== null && <GraphContinuation row={row} laneCount={laneCount} />}
      <div className="scm-detail__body">
        <p className="scm-detail__subject">{commit.subject}</p>
        <div className="scm-detail__meta">
          <CopyHashButton
            key={commit.hash}
            hash={commit.hash}
            shortHash={commit.hash.slice(0, 7)}
          />
          <span className="scm-detail__byline">
            {commit.authorName} committed {formatCommitDate(commit.date)}
          </span>
        </div>
        {commitFilesLoading && <p className="scm-detail__note">Loading changes…</p>}
        {!commitFilesLoading && commitFiles.length === 0 && (
          <p className="scm-detail__note">No file changes</p>
        )}
        {commitFiles.length > 0 && (
          <>
            <div className="scm-detail__heading">
              <span>{`${String(commitFiles.length)} ${commitFiles.length === 1 ? "file" : "files"} changed`}</span>
              <span className="scm-detail__counts">
                {kindCounts.map(({ kind, count }) => (
                  <span
                    key={kind}
                    className={`scm-badge--${kind}`}
                    title={`${String(count)} ${statusLabel(kind).toLowerCase()}`}
                  >
                    {`${statusLetter(kind)}${String(count)}`}
                  </span>
                ))}
              </span>
            </div>
            <ul className="tree scm-detail__files">
              {commitFiles.map((file) => (
                <CommitFileRow
                  key={`${file.originalPath ?? ""}>${file.path}`}
                  hash={commit.hash}
                  file={file}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
