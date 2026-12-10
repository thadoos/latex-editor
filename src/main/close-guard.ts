export interface CloseGuardWindow {
  on(event: "close", listener: (event: { preventDefault(): void }) => void): unknown;
  close(): void;
}

export interface CloseGuardOptions {
  readonly window: CloseGuardWindow;
  readonly flush: () => Promise<readonly string[] | null>;
  readonly confirmDiscard: (unsaved: readonly string[] | null) => Promise<boolean>;
  readonly isQuitting: () => boolean;
  readonly quit: () => void;
  readonly cancelQuit: () => void;
}

export function guardWindowClose({
  window,
  flush,
  confirmDiscard,
  isQuitting,
  quit,
  cancelQuit,
}: CloseGuardOptions): void {
  let approved = false;
  let flushing = false;

  const flushThenClose = async () => {
    const unsaved = await flush();
    const isSaved = unsaved !== null && unsaved.length === 0;
    if (!isSaved && !(await confirmDiscard(unsaved))) {
      cancelQuit();
      return;
    }
    approved = true;
    if (isQuitting()) {
      quit();
    } else {
      window.close();
    }
  };

  window.on("close", (event) => {
    if (approved) {
      return;
    }
    event.preventDefault();
    if (flushing) {
      return;
    }
    flushing = true;
    void flushThenClose().finally(() => {
      flushing = false;
    });
  });
}
