import { useState } from "react";
import { PROJECT_TEMPLATES } from "../../../shared/templates";
import { useWorkspace } from "../workspace/workspace-context";
import { Dialog } from "./Dialog";

export function NewProjectDialog() {
  const workspace = useWorkspace();
  const [selected, setSelected] = useState(PROJECT_TEMPLATES[0]?.id ?? "blank");
  const close = () => {
    workspace.setDialog(null);
  };

  return (
    <Dialog
      title="New Project"
      wide
      onClose={close}
      footer={
        <>
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => void workspace.createProject(selected)}
          >
            Choose Folder and Create
          </button>
        </>
      }
    >
      <div className="templates" role="radiogroup" aria-label="Template">
        {PROJECT_TEMPLATES.map((template) => (
          <button
            key={template.id}
            type="button"
            role="radio"
            aria-checked={template.id === selected}
            className={`template ${template.id === selected ? "template--selected" : ""}`}
            onClick={() => {
              setSelected(template.id);
            }}
            onDoubleClick={() => void workspace.createProject(template.id)}
          >
            <span className={`template__page template__page--${template.id}`} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="template__name">{template.name}</span>
            <span className="template__description">{template.description}</span>
          </button>
        ))}
      </div>
      <p className="dialog__hint">
        Pick an empty folder next. The project is plain .tex files you can keep in Git.
      </p>
    </Dialog>
  );
}
