import { describe, expect, it, vi } from "vitest";
import { switchOnceSaved } from "./switch-guard";

async function run(unsaved: readonly string[] | null) {
  const open = vi.fn(() => Promise.resolve());
  const refuse = vi.fn();
  await switchOnceSaved(() => Promise.resolve(unsaved), open, refuse);
  return { open, refuse };
}

describe("switchOnceSaved", () => {
  it("switches when everything is saved", async () => {
    const { open, refuse } = await run([]);

    expect(open).toHaveBeenCalled();
    expect(refuse).not.toHaveBeenCalled();
  });

  it("stays on the project when a file could not be saved", async () => {
    const { open, refuse } = await run(["main.tex"]);

    expect(open).not.toHaveBeenCalled();
    expect(refuse).toHaveBeenCalledWith("Save main.tex before switching projects.");
  });

  it("stays on the project when the editor does not answer", async () => {
    const { open, refuse } = await run(null);

    expect(open).not.toHaveBeenCalled();
    expect(refuse).toHaveBeenCalledWith(
      "The editor did not respond, so unsaved changes could be lost.",
    );
  });
});
