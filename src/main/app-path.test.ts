import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_ORIGIN, resolveAppPath } from "./app-path";

const root = resolve("/", "app", "renderer");

describe("resolveAppPath", () => {
  it("serves index.html for the origin root", () => {
    expect(resolveAppPath(root, `${APP_ORIGIN}/`)).toBe(join(root, "index.html"));
  });

  it("resolves nested assets inside the root", () => {
    expect(resolveAppPath(root, `${APP_ORIGIN}/assets/index-abc.js`)).toBe(
      join(root, "assets", "index-abc.js"),
    );
  });

  it.each([`${APP_ORIGIN}/../secret.txt`, `${APP_ORIGIN}/%2e%2e/secret.txt`])(
    "clamps dot segments in %s to the root",
    (url) => {
      expect(resolveAppPath(root, url)).toBe(join(root, "secret.txt"));
    },
  );

  it.each([
    `${APP_ORIGIN}/assets/%2e%2e%2f%2e%2e%2fsecret.txt`,
    `${APP_ORIGIN}/%00`,
    `${APP_ORIGIN}/%E0%A4%A`,
    "app://other-host/index.html",
    "file:///etc/passwd",
    "not a url",
  ])("rejects %s", (url) => {
    expect(resolveAppPath(root, url)).toBeNull();
  });
});
