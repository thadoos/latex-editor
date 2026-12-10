import { describe, expect, it } from "vitest";
import {
  closeTab,
  openTab,
  pinTab,
  recentOrder,
  reorderTab,
  replacedByOpen,
  type Tabs,
} from "./tabs";

const tabs: Tabs = { openPaths: ["a.tex", "b.tex", "c.tex"], previewPath: "b.tex" };

describe("openTab", () => {
  it("replaces the preview tab in place", () => {
    expect(replacedByOpen(tabs, "d.pdf", "preview")).toBe("b.tex");
    expect(openTab(tabs, "d.pdf", "preview")).toEqual({
      openPaths: ["a.tex", "d.pdf", "c.tex"],
      previewPath: "d.pdf",
    });
  });

  it("appends a preview tab when there is none", () => {
    expect(openTab({ openPaths: ["a.tex"], previewPath: null }, "b.tex", "preview")).toEqual({
      openPaths: ["a.tex", "b.tex"],
      previewPath: "b.tex",
    });
  });

  it("appends a permanent tab and keeps the preview", () => {
    expect(replacedByOpen(tabs, "d.tex", "permanent")).toBeNull();
    expect(openTab(tabs, "d.tex", "permanent")).toEqual({
      openPaths: ["a.tex", "b.tex", "c.tex", "d.tex"],
      previewPath: "b.tex",
    });
  });

  it("leaves open tabs as they are on preview", () => {
    expect(openTab(tabs, "a.tex", "preview")).toBe(tabs);
    expect(openTab(tabs, "b.tex", "preview")).toBe(tabs);
  });

  it("pins the preview tab on permanent open", () => {
    expect(openTab(tabs, "b.tex", "permanent").previewPath).toBeNull();
  });
});

describe("pinTab", () => {
  it("only affects the preview tab", () => {
    expect(pinTab(tabs, "a.tex")).toBe(tabs);
    expect(pinTab(tabs, "b.tex").previewPath).toBeNull();
  });
});

describe("closeTab", () => {
  it("clears the preview only when closing it", () => {
    expect(closeTab(tabs, "a.tex").previewPath).toBe("b.tex");
    expect(closeTab(tabs, "b.tex")).toEqual({
      openPaths: ["a.tex", "c.tex"],
      previewPath: null,
    });
  });
});

describe("reorderTab", () => {
  it("pins the dragged preview tab", () => {
    expect(reorderTab(tabs, "b.tex", null)).toEqual({
      openPaths: ["a.tex", "c.tex", "b.tex"],
      previewPath: null,
    });
  });

  it("keeps the preview when another tab moves", () => {
    expect(reorderTab(tabs, "c.tex", "a.tex")).toEqual({
      openPaths: ["c.tex", "a.tex", "b.tex"],
      previewPath: "b.tex",
    });
  });

  it("does nothing when the order is unchanged", () => {
    expect(reorderTab(tabs, "b.tex", "c.tex")).toBe(tabs);
    expect(reorderTab(tabs, "missing.tex", null)).toBe(tabs);
  });
});

describe("recentOrder", () => {
  const open = ["a.tex", "b.tex", "c.tex"];

  it("puts the active file first and the rest in tab order without history", () => {
    expect(recentOrder([], open, "b.tex")).toEqual(["b.tex", "a.tex", "c.tex"]);
  });

  it("keeps the earlier order behind the newly active file", () => {
    expect(recentOrder(["c.tex", "a.tex", "b.tex"], open, "b.tex")).toEqual([
      "b.tex",
      "c.tex",
      "a.tex",
    ]);
  });

  it("drops closed files", () => {
    expect(recentOrder(["gone.tex", "c.tex"], open, "a.tex")).toEqual(["a.tex", "c.tex", "b.tex"]);
  });

  it("is empty without tabs", () => {
    expect(recentOrder(["a.tex"], [], null)).toEqual([]);
  });
});
