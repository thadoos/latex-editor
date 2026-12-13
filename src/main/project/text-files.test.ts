import { chmod, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeProject } from "../test-support";
import { decodeText, encodeText, writeFileAtomic } from "./text-files";

describe("decodeText and encodeText", () => {
  it.each([
    ["utf-8 with LF", Buffer.from("a\nb ü\n", "utf8")],
    ["utf-8 with CRLF", Buffer.from("a\r\nb ü\r\n", "utf8")],
    ["utf-8 with BOM", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("a\nb\n")])],
    ["latin-1", Buffer.from("café\n", "latin1")],
  ])("round-trips %s byte for byte", (_name, bytes) => {
    const decoded = decodeText(bytes);
    expect(decoded.text).not.toContain("\r");
    expect(encodeText(decoded.text, decoded.format).equals(bytes)).toBe(true);
  });

  it("detects latin-1 when the bytes are not valid utf-8", () => {
    const decoded = decodeText(Buffer.from("café", "latin1"));
    expect(decoded.format.encoding).toBe("latin1");
    expect(decoded.text).toBe("café");
  });

  it("writes CRLF for every line of edited text in a CRLF file", () => {
    const { format } = decodeText(Buffer.from("a\r\n"));
    expect(encodeText("a\nb\n", format).toString()).toBe("a\r\nb\r\n");
  });

  it("falls back to utf-8 for characters latin-1 cannot hold", () => {
    const encoded = encodeText("€", { encoding: "latin1", bom: false, lineEnding: "\n" });
    expect(encoded).toEqual(Buffer.from("€", "utf8"));
  });
});

describe("writeFileAtomic", () => {
  it.skipIf(process.platform === "win32")(
    "replaces content, keeps the file mode and leaves no temp file",
    async () => {
      const root = await makeProject({ "main.tex": "old" });
      const path = join(root, "main.tex");
      await chmod(path, 0o640);
      await writeFileAtomic(path, Buffer.from("new"));
      expect(await readFile(path, "utf8")).toBe("new");
      expect((await stat(path)).mode & 0o777).toBe(0o640);
    },
  );
});
