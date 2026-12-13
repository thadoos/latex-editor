import { chmod } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import { locateTexInstall } from "./locate";

describe("locateTexInstall", () => {
  it.skipIf(process.platform === "win32")(
    "finds an executable latexmk on PATH, skipping non-executable copies",
    async () => {
      const root = await makeProject({ "a/latexmk": "#!/bin/sh\n", "b/latexmk": "#!/bin/sh\n" });
      await chmod(join(root, "a", "latexmk"), 0o644);
      await chmod(join(root, "b", "latexmk"), 0o755);
      const found = await locateTexInstall({
        platform: "linux",
        pathVariable: [join(root, "missing"), join(root, "a"), join(root, "b")].join(delimiter),
        home: root,
      });
      expect(found?.latexmk).toBe(join(root, "b", "latexmk"));
      expect(found?.binDir).toBe(join(root, "b"));
    },
  );

  it.skipIf(process.platform === "win32")(
    "prefers the newest TeX Live year, then TinyTeX, when PATH has no TeX",
    async () => {
      const root = await makeProject({
        "system/usr/local/texlive/2025/bin/universal-darwin/latexmk": "",
        "system/usr/local/texlive/2026/bin/universal-darwin/latexmk": "",
        "home/Library/TinyTeX/bin/universal-darwin/latexmk": "",
      });
      const newest = join(root, "system/usr/local/texlive/2026/bin/universal-darwin");
      const tinyTex = join(root, "home/Library/TinyTeX/bin/universal-darwin");
      for (const dir of [
        newest,
        tinyTex,
        join(root, "system/usr/local/texlive/2025/bin/universal-darwin"),
      ]) {
        await chmod(join(dir, "latexmk"), 0o755);
      }
      const environment = {
        platform: "darwin" as const,
        pathVariable: "",
        home: join(root, "home"),
        systemRoot: join(root, "system"),
      };
      expect((await locateTexInstall(environment))?.binDir).toBe(newest);
      await chmod(join(newest, "latexmk"), 0o644);
      await chmod(join(root, "system/usr/local/texlive/2025/bin/universal-darwin/latexmk"), 0o644);
      expect((await locateTexInstall(environment))?.binDir).toBe(tinyTex);
    },
  );

  it("returns null when nothing is installed", async () => {
    const root = await makeProject({});
    await expect(
      locateTexInstall({ platform: "darwin", pathVariable: "", home: root, systemRoot: root }),
    ).resolves.toBeNull();
  });

  it("skips a perl that cannot run and picks the next working one", async () => {
    const root = await makeProject({
      "tex/latexmk": "",
      "broken/perl": "",
      "system/usr/bin/perl": "",
    });
    for (const file of ["tex/latexmk", "broken/perl", "system/usr/bin/perl"]) {
      await chmod(join(root, file), 0o755);
    }
    const probed: string[] = [];
    const found = await locateTexInstall(
      {
        platform: "darwin",
        pathVariable: [join(root, "tex"), join(root, "broken")].join(delimiter),
        home: root,
        systemRoot: join(root, "system"),
      },
      (perl) => {
        probed.push(perl);
        return Promise.resolve(!perl.includes("broken"));
      },
    );
    expect(probed[0]).toBe(join(root, "broken", "perl"));
    expect(found?.perl).toBe(join(root, "system", "usr", "bin", "perl"));
  });
});
