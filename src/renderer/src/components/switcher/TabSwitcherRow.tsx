import { isDiffKey } from "../../../../shared/git";
import { diffTabLabel } from "../../workspace/tab-labels";
import { SearchResultRow } from "../search/SearchResultRow";

interface TabSwitcherRowProps {
  readonly path: string;
  readonly selected: boolean;
  readonly onHover: () => void;
  readonly onChoose: () => void;
}

export function TabSwitcherRow({ path, selected, onHover, onChoose }: TabSwitcherRowProps) {
  return (
    <SearchResultRow
      item={{
        kind: "file",
        id: path,
        file: { path: isDiffKey(path) ? diffTabLabel(path) : path, positions: [] },
      }}
      selected={selected}
      onHover={onHover}
      onChoose={onChoose}
    />
  );
}
