import { describe, expect, it, vi } from "vitest";
import { ImageStore } from "./image-store";

describe("ImageStore", () => {
  it("reads each image once until cleared", async () => {
    const read = vi.fn(() => Promise.resolve(new Uint8Array([1])));
    const store = new ImageStore(read);

    const first = await store.url("a.png");
    expect(await store.url("a.png")).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);

    store.clear();
    await store.url("a.png");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("tries again after a failed read", async () => {
    const read = vi
      .fn<() => Promise<Uint8Array>>()
      .mockRejectedValueOnce(new Error("missing"))
      .mockResolvedValue(new Uint8Array([1]));
    const store = new ImageStore(read);

    await expect(store.url("a.svg")).rejects.toThrow("missing");
    await expect(store.url("a.svg")).resolves.toMatch(/^blob:/);
  });
});
