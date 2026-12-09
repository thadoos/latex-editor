import { describe, expect, it } from "vitest";
import { CompileScheduler } from "./scheduler";

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("CompileScheduler", () => {
  it("queues exactly one follow-up for any number of requests during a run", async () => {
    const gates = [deferred(), deferred()];
    let runs = 0;
    const scheduler = new CompileScheduler(async () => {
      const gate = gates[runs];
      runs++;
      await gate?.promise;
    });
    const first = scheduler.request();
    void scheduler.request();
    void scheduler.request();
    void scheduler.request();
    expect(runs).toBe(1);
    gates[0]?.resolve();
    await Promise.resolve();
    gates[1]?.resolve();
    await first;
    expect(runs).toBe(2);
    expect(scheduler.busy).toBe(false);
  });

  it("recovers after a failing task", async () => {
    let runs = 0;
    const scheduler = new CompileScheduler(() => {
      runs++;
      return runs === 1 ? Promise.reject(new Error("boom")) : Promise.resolve();
    });
    await expect(scheduler.request()).rejects.toThrow("boom");
    await scheduler.request();
    expect(runs).toBe(2);
  });
});
