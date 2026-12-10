import type { ResultItem } from "../../search/search-items";
import { FileIcon } from "../FileIcon";
import { PopupRow } from "../popup/PopupRow";
import { HighlightedText } from "./HighlightedText";

interface SearchResultRowProps {
  readonly item: ResultItem;
  readonly selected: boolean;
  readonly onHover: () => void;
  readonly onChoose: () => void;
}

function range(start: number, length: number): number[] {
  return Array.from({ length }, (_, offset) => start + offset);
}

function RowContent({ item }: { readonly item: ResultItem }) {
  if (item.kind === "text") {
    const { match } = item;
    return (
      <>
        <span className="search-row__main search-row__snippet">
          <HighlightedText
            text={match.preview}
            positions={range(match.previewColumn, match.length)}
          />
        </span>
        <span className="search-row__detail">
          {match.path}:{match.line}
        </span>
      </>
    );
  }
  const { path, positions } = item.file;
  const nameStart = path.lastIndexOf("/") + 1;
  return (
    <>
      <span className="search-row__main">
        <HighlightedText
          text={path.slice(nameStart)}
          positions={positions.map((position) => position - nameStart)}
        />
      </span>
      <span className="search-row__detail">
        <HighlightedText text={path.slice(0, Math.max(0, nameStart - 1))} positions={positions} />
      </span>
    </>
  );
}

export function SearchResultRow({ item, selected, onHover, onChoose }: SearchResultRowProps) {
  const path = item.kind === "file" ? item.file.path : item.match.path;

  return (
    <PopupRow selected={selected} onHover={onHover} onChoose={onChoose}>
      <FileIcon path={path} kind="file" />
      <RowContent item={item} />
    </PopupRow>
  );
}
