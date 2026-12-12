import { GitService } from "./git-service";
import { watchGitMetadata } from "./git-watcher";
import { GitRepository, type GitRepositoryOptions } from "./repository";

export interface GitHandle {
  readonly service: GitService;
  readonly watch: () => Promise<void>;
  readonly close: () => void;
}

export async function openGit(
  root: string,
  notify: () => void,
  options: GitRepositoryOptions = {},
): Promise<GitHandle> {
  const repository = await GitRepository.open(root, options);
  await repository.excludeBuildDir();
  const service = new GitService(repository, notify);
  let watcher: { close(): void } | null = null;
  let closed = false;
  const watch = async () => {
    const dirs = await repository.metadataDirs().catch(() => []);
    if (closed) return;
    watcher?.close();
    watcher = watchGitMetadata(dirs, () => {
      service.refresh();
    });
  };
  await watch();
  return {
    service,
    watch,
    close: () => {
      closed = true;
      watcher?.close();
      service.close();
    },
  };
}
