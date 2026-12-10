import { isPdf } from "../../../../shared/file-types";
import type { Workspace } from "../../workspace/workspace";
import { focusOpenPdf } from "../focus-open-pdf";

export function commitTabSwitch(workspace: Workspace): void {
  void workspace.commitTabSwitcher().then((path) => {
    if (path !== null && isPdf(path)) {
      requestAnimationFrame(focusOpenPdf);
    }
  });
}
