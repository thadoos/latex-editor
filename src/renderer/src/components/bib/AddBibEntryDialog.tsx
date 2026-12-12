import { useState } from "react";
import { isValidBibKey, rewriteBibKey } from "../../bib/bib-key";
import { bibDraftStore, useBibDraft } from "../../bib/use-bib-draft";
import { useWorkspace, useWorkspaceSnapshot } from "../../workspace/workspace-context";
import { Dialog } from "../Dialog";
import { chooseBibFile, collectBibFiles } from "./bib-files";
import { BibAddedNotice } from "./BibAddedNotice";
import { BibInputStep } from "./BibInputStep";
import { BibPreviewStep } from "./BibPreviewStep";

export function AddBibEntryDialog() {
  const workspace = useWorkspace();
  const { tree, activePath } = useWorkspaceSnapshot();
  const draft = useBibDraft();
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const files = collectBibFiles(tree);
  const file = chooseBibFile(files, draft.file);
  const { entry, added } = draft;
  const resolving = draft.status === "resolving";
  const keyValid = isValidBibKey(draft.key);

  const close = () => {
    workspace.setDialog(null);
  };

  const resolve = () => {
    setAddError(null);
    void bibDraftStore.resolve((input) => workspace.resolveBibEntry(input));
  };

  const add = async () => {
    if (entry === null || adding || !keyValid) return;
    setAdding(true);
    setAddError(null);
    const bibtex = draft.key === entry.key ? entry.bibtex : rewriteBibKey(entry.bibtex, draft.key);
    const result = await workspace.addBibEntry({ file, bibtex });
    setAdding(false);
    if (result.ok) {
      bibDraftStore.completeAdd(result.key);
    } else {
      setAddError(result.message);
    }
  };

  return (
    <Dialog
      title="Add Bibliography Entry"
      wide
      onClose={close}
      footer={
        <>
          {(draft.input !== "" || entry !== null) && (
            <button
              type="button"
              className="button bib-dialog__reset"
              onClick={() => {
                setAddError(null);
                bibDraftStore.clear();
              }}
            >
              Clear
            </button>
          )}
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          {entry === null ? (
            <button
              type="button"
              className="button button--primary"
              title="Cmd/Ctrl+Enter"
              disabled={resolving || draft.input.trim() === ""}
              onClick={resolve}
            >
              {resolving ? "Resolving..." : "Resolve"}
            </button>
          ) : (
            <button
              type="button"
              className="button button--primary"
              disabled={adding || !keyValid}
              onClick={() => void add()}
            >
              Add
            </button>
          )}
        </>
      }
    >
      <div className="bib-dialog">
        {added !== null && (
          <BibAddedNotice
            addedKey={added.key}
            canInsert={activePath !== null}
            onInsert={() => {
              workspace.insertText(`\\cite{${added.key}}`);
            }}
          />
        )}
        {entry === null ? (
          <BibInputStep
            input={draft.input}
            resolving={resolving}
            error={draft.error}
            onChange={(input) => {
              bibDraftStore.setInput(input);
            }}
            onClearInput={() => {
              bibDraftStore.clearInput();
            }}
            onResolve={resolve}
          />
        ) : (
          <BibPreviewStep
            entry={entry}
            keyValue={draft.key}
            files={files}
            file={file}
            error={addError}
            onKeyChange={(key) => {
              bibDraftStore.setKey(key);
            }}
            onFileChange={(next) => {
              bibDraftStore.setFile(next);
            }}
            onClearInput={() => {
              bibDraftStore.clearInput();
            }}
          />
        )}
      </div>
    </Dialog>
  );
}
