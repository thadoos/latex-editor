import { shortcutGroups } from "../../../../shared/commands";

export function ShortcutsSection() {
  return shortcutGroups(window.latexApp.platform).map((group) => (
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
  ));
}
