interface SyncCounts {
  readonly ahead: number;
  readonly behind: number;
  readonly upstream: string | null;
}

interface SyncAvailabilityArgs {
  readonly branch: string | null;
  readonly hasCommits: boolean;
  readonly remoteCount: number;
  readonly syncing: boolean;
  readonly merging: boolean;
}

interface FetchAvailabilityArgs {
  readonly remoteCount: number;
  readonly syncing: boolean;
}

export interface SyncAvailability {
  readonly enabled: boolean;
  readonly reason: string | null;
}

const ENABLED: SyncAvailability = { enabled: true, reason: null };

function blocked(reason: string): SyncAvailability {
  return { enabled: false, reason };
}

export function syncLabel({ ahead, behind, upstream }: SyncCounts): string {
  if (upstream === null) return ahead > 0 ? "Publish" : "";
  if (ahead === 0 && behind === 0) return "Synced";
  const parts: string[] = [];
  if (behind > 0) parts.push(`${String(behind)}↓`);
  if (ahead > 0) parts.push(`${String(ahead)}↑`);
  return parts.join(" ");
}

export function syncBadge(counts: SyncCounts, publishable: boolean): string {
  const label = syncLabel(counts);
  if (label === "Synced") return "";
  if (label === "" && counts.upstream === null && publishable) return "Publish";
  return label;
}

export function syncTitle(counts: SyncCounts, reason: string | null): string {
  if (reason !== null) return `Sync: ${reason}`;
  if (counts.upstream === null) return "Sync: publish branch";
  const parts: string[] = [];
  if (counts.behind > 0) parts.push(`pull ${String(counts.behind)}`);
  if (counts.ahead > 0) parts.push(`push ${String(counts.ahead)}`);
  return parts.length > 0 ? `Sync: ${parts.join(", ")}` : "Sync: up to date";
}

export function canSync({
  branch,
  hasCommits,
  remoteCount,
  syncing,
  merging,
}: SyncAvailabilityArgs): SyncAvailability {
  if (syncing) return blocked("A sync is already running");
  if (merging) return blocked("Finish or abort the merge first");
  if (branch === null) return blocked("Switch to a branch first");
  if (!hasCommits) return blocked("Make a first commit before syncing");
  if (remoteCount === 0) return blocked("No remote configured. Add one from the branch menu");
  return ENABLED;
}

export function canFetch({ remoteCount, syncing }: FetchAvailabilityArgs): SyncAvailability {
  if (syncing) return blocked("A sync is already running");
  if (remoteCount === 0) return blocked("No remote configured. Add one from the branch menu");
  return ENABLED;
}
