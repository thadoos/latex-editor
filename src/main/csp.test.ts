import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./csp";

describe("buildContentSecurityPolicy", () => {
  it("allows only self-hosted scripts in production", () => {
    const policy = buildContentSecurityPolicy({ devServer: false });
    expect(policy).toContain("script-src 'self';");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toContain("ws://");
  });

  it("relaxes scripts and sockets only for the dev server", () => {
    const policy = buildContentSecurityPolicy({ devServer: true });
    expect(policy).toContain("script-src 'self' 'unsafe-inline';");
    expect(policy).toContain("connect-src 'self' ws://localhost:*;");
  });

  it("blocks plugins, base rewriting, forms and framing", () => {
    const policy = buildContentSecurityPolicy({ devServer: false });
    for (const directive of ["object-src", "base-uri", "form-action", "frame-ancestors"]) {
      expect(policy).toContain(`${directive} 'none'`);
    }
  });
});
