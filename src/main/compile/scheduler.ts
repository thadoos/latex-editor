export class CompileScheduler {
  #running: Promise<void> | null = null;
  #queued = false;

  constructor(private readonly task: () => Promise<void>) {}

  request(): Promise<void> {
    if (this.#running !== null) {
      this.#queued = true;
      return this.#running;
    }
    this.#running = this.#drain();
    return this.#running;
  }

  get busy(): boolean {
    return this.#running !== null;
  }

  #takeQueued(): boolean {
    const queued = this.#queued;
    this.#queued = false;
    return queued;
  }

  async #drain(): Promise<void> {
    try {
      do {
        await this.task();
      } while (this.#takeQueued());
    } finally {
      this.#running = null;
    }
  }
}
