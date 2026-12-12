import bracesMark from "../../../../resources/icons/braces-mark.png";
import xlMark from "../../../../resources/icons/xl-mark.png";
import type { AppIcon } from "../../../shared/api";
import { useWorkspaceSnapshot } from "../workspace/workspace-context";

const MARKS: Readonly<Record<AppIcon, string>> = {
  xl: xlMark,
  braces: bracesMark,
};

export function AppMark() {
  const { settings } = useWorkspaceSnapshot();
  const maskImage = `url("${MARKS[settings?.appIcon ?? "xl"]}")`;

  return (
    <span className="app-mark" aria-hidden="true">
      <span className="app-mark__glyph" style={{ maskImage }} />
    </span>
  );
}
