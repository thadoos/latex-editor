import { shortcutGroups } from "../../../../shared/commands";

export function ShortcutsSection({ query }: { readonly query: string }) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const groups = shortcutGroups(window.latexApp.platform)
    .map((group) => ({
      ...group,
      shortcuts: group.shortcuts.filter((shortcut) =>
        `${group.title} ${shortcut.label} ${shortcut.keys}`
          .toLocaleLowerCase()
          .includes(normalizedQuery),
      ),
    }))
    .filter(({ shortcuts }) => shortcuts.length > 0);

  return (
    <>
      {groups.length > 0 ? (
        groups.map((group) => (
          <section key={group.title} className="shortcuts">
            <h3 className="shortcuts__title">{group.title}</h3>
            <dl className="shortcuts__list">
              {group.shortcuts.map((shortcut) => (
                <div key={shortcut.label} className="shortcuts__item">
                  <dt>{shortcut.label}</dt>
                  <dd>
                    <kbd className="shortcuts__keys">{shortcut.keys}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))
      ) : (
        <p className="shortcuts__empty">No shortcuts found.</p>
      )}
    </>
  );
}
