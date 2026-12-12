import type { LatexAppApi } from "../../../shared/api";
import type { GitApi } from "./git-store";

export function bindGitApi(api: LatexAppApi, root: string): GitApi {
  return {
    ...api,
    gitMerge: () => api.gitMerge(root),
    gitPush: () => api.gitPush(root),
  };
}
