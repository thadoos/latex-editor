import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { folderName } from "../project-paths";
import { useWorkspace, useWorkspaceSnapshot } from "../workspace/workspace-context";
import { Dialog } from "./Dialog";

export function RenameProjectDialog() {
  const workspace = useWorkspace();
  const { project, renameRoot, recentNames } = useWorkspaceSnapshot();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(() => {
    if (renameRoot === null) {
      return "";
    }
    return renameRoot === project?.root
      ? project.name
      : (recentNames[renameRoot] ?? folderName(renameRoot));
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    inputRef.current?.select();
  }, []);

  const close = () => {
    workspace.setDialog(null);
  };

  const submit = async () => {
    if (pending) {
      return;
    }
    setPending(true);
    const failure = await workspace.renameProject(name);
    setPending(false);
    setError(failure);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <Dialog
      title="Rename Project"
      onClose={close}
      initialFocusRef={inputRef}
      footer={
        <>
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="button button--primary"
            disabled={pending}
            onClick={() => void submit()}
          >
            Rename
          </button>
        </>
      }
    >
      <input
        ref={inputRef}
        type="text"
        className="branch-form__input"
        aria-label="Project name"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
        onKeyDown={onKeyDown}
      />
      {error !== null && <p className="dialog__error">{error}</p>}
      <p className="dialog__hint">Leave empty to use the folder name.</p>
    </Dialog>
  );
}
