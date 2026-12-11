import { describe, expect, it } from "vitest";
import { validateRemoteName, validateRemoteUrl } from "./remote-validation";

describe("validateRemoteName", () => {
  it.each(["origin", "up.stream_1", "a-b"])("accepts %s", (name) => {
    expect(validateRemoteName(name)).toBeNull();
  });

  it.each(["-x", "a b", "", "a/b", "a\0b", "é"])("rejects %j", (name) => {
    expect(validateRemoteName(name)).toEqual(expect.any(String));
  });
});

describe("validateRemoteUrl", () => {
  it.each([
    "https://github.com/a/b.git",
    "git@github.com:a/b.git",
    "ssh://git@host/a.git",
    "/tmp/bare.git",
  ])("accepts %s", (url) => {
    expect(validateRemoteUrl(url)).toBeNull();
  });

  it.each([
    "--upload-pack=sh",
    "-x",
    "ext::sh -c id",
    "EXT::x",
    "ext::x",
    "fd::3",
    "FD::3",
    "a b",
    "",
    "a\0b",
    "a\tb",
    "a\nb",
  ])("rejects %j", (url) => {
    expect(validateRemoteUrl(url)).toEqual(expect.any(String));
  });
});
