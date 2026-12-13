import { displayPath, folderName } from "../project-paths";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";

export function Welcome() {
  const workspace = useWorkspace();
  const { settings, recentNames } = useWorkspaceSnapshot();
  const recent = settings?.recentProjects ?? [];

  return (
    <div className="welcome">
      <div className="welcome__sheet" aria-hidden="true">
        <span className="welcome__glyph">∫</span>
      </div>
      <div className="welcome__body">
        <h1>LaTeX Editor</h1>
        <p>
          Write LaTeX with the PDF beside it. Projects stay in ordinary folders on this computer.
        </p>
        <div className="welcome__actions">
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              workspace.setDialog("new-project");
            }}
          >
            New Project…
          </button>
          <button type="button" className="button" onClick={() => void workspace.openProject()}>
            Open Folder…
          </button>
        </div>
        {recent.length > 0 && (
          <section className="recent" aria-label="Recent projects">
            <h2>Recent</h2>
            <ul>
              {recent.map((root) => (
                <li key={root}>
                  <button
                    type="button"
                    className="recent__item"
                    onClick={(event) => {
                      if (event.ctrlKey && window.latexApp.platform === "darwin") {
                        return;
                      }
                      void workspace.openProject(root);
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      void workspace.showRecentProjectMenu(root);
                    }}
                  >
                    <span className="recent__name">{recentNames[root] ?? folderName(root)}</span>
                    <span className="recent__path">{displayPath(root)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
