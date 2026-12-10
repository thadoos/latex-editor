import { chmod } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_APP_SETTINGS } from "../settings/app-settings";
import { makeProject } from "../test-support";
import { TexManager } from "./tex-manager";

describe("TexManager.current", () => {
  it("waits for a detection that is still running instead of reporting no TeX", async () => {
    const root = await makeProject({ "tex/bin/latexmk": "#!/bin/sh\n" });
    const binDir = join(root, "tex", "bin");
    await chmod(join(binDir, "latexmk"), 0o755);
    const manager = new TexManager({
      installRoot: join(root, "managed"),
      environment: { platform: "linux", pathVariable: "", home: root },
      arch: "x64",
      settings: () => ({ ...DEFAULT_APP_SETTINGS, texSource: "custom", customTexPath: binDir }),
      onStatus: () => undefined,
    });

    void manager.resolve();
    expect(manager.install).toBeNull();

    const install = await manager.current();
    expect(install?.binDir).toBe(binDir);
  });
});
