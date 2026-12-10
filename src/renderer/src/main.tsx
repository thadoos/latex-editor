import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Workspace } from "./workspace/workspace";
import { WorkspaceContext } from "./workspace/workspace-context";
import "@fontsource-variable/inter/opsz.css";
import "./styles.css";

const container = document.getElementById("root");
if (container === null) {
  throw new Error("Missing #root element");
}

const workspace = new Workspace(window.latexApp);

createRoot(container).render(
  <StrictMode>
    <WorkspaceContext.Provider value={workspace}>
      <App />
    </WorkspaceContext.Provider>
  </StrictMode>,
);
