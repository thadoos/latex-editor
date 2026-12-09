export class DebouncedSaver {
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  readonly #inFlight = new Map<string, Promise<void>>();

  constructor(
    private readonly delayMs: number,
    private readonly save: (path: string) => Promise<void>,
  ) {}

  schedule(path: string): void {
    this.#clearTimer(path);
    this.#timers.set(
      path,
      setTimeout(() => {
        this.#timers.delete(path);
        void this.#run(path);
      }, this.delayMs),
    );
  }

  cancel(path: string): void {
    this.#clearTimer(path);
  }

  async flush(path: string): Promise<void> {
    if (this.#timers.has(path)) {
      this.#clearTimer(path);
      await this.#run(path);
    } else {
      await this.#inFlight.get(path);
    }
  }

  async flushAll(): Promise<void> {
    const paths = new Set([...this.#timers.keys(), ...this.#inFlight.keys()]);
    await Promise.all([...paths].map((path) => this.flush(path)));
  }

  get pendingCount(): number {
    return this.#timers.size;
  }

  #clearTimer(path: string): void {
    const timer = this.#timers.get(path);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.#timers.delete(path);
    }
  }

  async #run(path: string): Promise<void> {
    const previous = this.#inFlight.get(path) ?? Promise.resolve();
    const next = previous.then(() => this.save(path));
    this.#inFlight.set(path, next);
    try {
      await next;
    } finally {
      if (this.#inFlight.get(path) === next) {
        this.#inFlight.delete(path);
      }
    }
  }
}
