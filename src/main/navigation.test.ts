import { describe, expect, it } from "vitest";
import { hasSameOrigin } from "./navigation";

describe("hasSameOrigin", () => {
  it("accepts another page on the app origin", () => {
    expect(hasSameOrigin("app://renderer/other.html", "app://renderer/index.html")).toBe(true);
  });

  it("accepts the dev server origin", () => {
    expect(hasSameOrigin("http://localhost:5173/x", "http://localhost:5173/")).toBe(true);
  });

  it.each([
    ["https://example.com/", "app://renderer/index.html"],
    ["http://localhost:5174/", "http://localhost:5173/"],
    ["app://evil/index.html", "app://renderer/index.html"],
    ["garbage", "app://renderer/index.html"],
  ])("rejects %s against %s", (candidate, reference) => {
    expect(hasSameOrigin(candidate, reference)).toBe(false);
  });
});
