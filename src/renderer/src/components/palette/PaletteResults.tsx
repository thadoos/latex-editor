import { PopupRow } from "../popup/PopupRow";
import { HighlightedText } from "../search/HighlightedText";
import type { PaletteGroup } from "./palette-groups";

interface PaletteResultsProps {
  readonly groups: readonly PaletteGroup[];
  readonly active: number;
  readonly onHighlight: (index: number) => void;
}

export function PaletteResults({ groups, active, onHighlight }: PaletteResultsProps) {
  const rows = groups.flatMap((group) => group.rows);

  return (
    <div className="search-panel__results" role="listbox">
      {groups.map((group) => (
        <section key={group.label ?? "options"}>
          {group.label !== null && <h2 className="search-panel__group">{group.label}</h2>}
          {group.rows.map((row) => {
            const index = rows.indexOf(row);
            return (
              <PopupRow
                key={row.id}
                selected={index === active}
                onHover={() => {
                  onHighlight(index);
                }}
                onChoose={row.choose}
              >
                <span className="search-row__main">
                  <HighlightedText text={row.label} positions={row.matches} />
                </span>
                {row.detail !== null && <span className="search-row__trailing">{row.detail}</span>}
              </PopupRow>
            );
          })}
        </section>
      ))}
      {rows.length === 0 && <p className="search-panel__empty">No results.</p>}
    </div>
  );
}
