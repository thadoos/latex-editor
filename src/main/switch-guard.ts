export async function switchOnceSaved(
  flush: () => Promise<readonly string[] | null>,
  open: () => Promise<void>,
  refuse: (detail: string) => void,
): Promise<void> {
  const unsaved = await flush();
  if (unsaved === null) {
    refuse("The editor did not respond, so unsaved changes could be lost.");
    return;
  }
  const path = unsaved.at(0);
  if (path !== undefined) {
    refuse(`Save ${path} before switching projects.`);
    return;
  }
  await open();
}
